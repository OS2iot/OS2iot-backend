import { BadRequestException, forwardRef, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
  DeleteResult,
  EntityManager,
  FindOptionsWhere,
  In,
  OrderByCondition,
  Repository,
  SelectQueryBuilder,
} from "typeorm";

import { CreateDataTargetConnectionDto } from "@dto/create-data-target-connection.dto";
import { ListAllConnectionsResponseDto } from "@dto/list-all-connections-response.dto";
import { ListAllEntitiesDto } from "@dto/list-all-entities.dto";
import { UpdateIoTDevicePayloadDecoderDataTargetConnectionDto } from "@dto/update-iot-device-payload-decoder-data-target-connection.dto";
import { ErrorCodes } from "@enum/error-codes.enum";
import { PayloadDecoderService } from "@services/data-management/payload-decoder.service";
import { DataTargetService } from "@services/data-targets/data-target.service";

import { IoTDeviceService } from "./iot-device.service";
import { IoTDevice } from "@entities/iot-device.entity";
import { ListAllConnectionsQuery } from "@dto/list-all-connections.query";
import { ApplicationService } from "@services/device-management/application.service";
import { DataTargetConnection } from "@entities/data-target-connection.entity";
import { DataTargetConnectionConsumer } from "@entities/data-target-connection-consumer.entity";
import { CreateDataTargetConnectionConsumerDto } from "@dto/create-data-target-connection-consumer.dto";
import { sum } from "lodash";

@Injectable()
export class DataTargetConnectionService {
  constructor(
    @InjectRepository(DataTargetConnection)
    private repository: Repository<DataTargetConnection>,
    @InjectRepository(DataTargetConnectionConsumer)
    private consumerRepository: Repository<DataTargetConnectionConsumer>,
    @Inject(forwardRef(() => ApplicationService))
    private applicationService: ApplicationService,
    @Inject(forwardRef(() => IoTDeviceService))
    private ioTDeviceService: IoTDeviceService,
    @Inject(forwardRef(() => DataTargetService))
    private dataTargetService: DataTargetService,
    @Inject(forwardRef(() => PayloadDecoderService))
    private payloadDecoderService: PayloadDecoderService
  ) {}

  async findAndCountWithPagination(
    query?: ListAllEntitiesDto,
    allowed?: number[]
  ): Promise<ListAllConnectionsResponseDto> {
    if (allowed != undefined) {
      return await this.findAndCountWithPaginationAndWhitelist(query, allowed);
    } else {
      return await this.findAllWithWhereQueryBuilder(this.genDefaultQuery(), query.limit, query.offset, query.sort);
    }
  }

  async findAndCountWithPaginationAndWhitelist(
    query?: ListAllEntitiesDto,
    allowed?: number[]
  ): Promise<ListAllConnectionsResponseDto> {
    if (allowed.length === 0) {
      return {
        data: [],
        count: 0,
      };
    }
    const innerQuery = this.genDefaultQuery().where("d.application In(:...appIds)", {
      appIds: allowed,
    });
    return await this.findAllWithWhereQueryBuilder(innerQuery, query.limit, query.offset, query.sort);
  }

  async findAllByIoTDeviceIdWithDeviceModel(id: number): Promise<ListAllConnectionsResponseDto> {
    const query = this.genDefaultQuery().leftJoinAndSelect("d.deviceModel", "dm").where("d.id = :deviceId", {
      deviceId: id,
    });
    return await this.findAllWithWhereQueryBuilder(query);
  }

  async findBySimilarConnection(applicationId: number, dataTargetId: number): Promise<DataTargetConnection[]> {
    return (
      await this.findAllWithWhere({
        application: {
          id: applicationId,
        },
        dataTarget: {
          id: dataTargetId,
        },
      })
    ).data;
  }

  async findAllByIoTDeviceId(id: number, allowed?: number[]): Promise<ListAllConnectionsResponseDto> {
    if (allowed != undefined) {
      if (allowed.length === 0) {
        return {
          data: [],
          count: 0,
        };
      }
      const query = this.genDefaultQuery().where("d.id = :deviceId and d.application In(:...appIds)", {
        deviceId: id,
        appIds: allowed,
      });
      return await this.findAllWithWhereQueryBuilder(query);
    } else {
      const query = this.genDefaultQuery().where("d.id = :deviceId", {
        deviceId: id,
      });
      return await this.findAllWithWhereQueryBuilder(query);
    }
  }

  async findAllByPayloadDecoderId(id: number, allowedOrganisations?: number[]): Promise<ListAllConnectionsResponseDto> {
    if (allowedOrganisations != undefined) {
      if (allowedOrganisations.length === 0) {
        return {
          data: [],
          count: 0,
        };
      }
      const query = this.genDefaultQuery()
        .innerJoin("deviceApp.belongsTo", "deviceOrg")
        .innerJoin("dataTargetApp.belongsTo", "dataTargetOrg")
        .where(
          'pd.id = :payloadDecoderId and "deviceOrg"."id" In(:...orgIds) and "dataTargetOrg"."id" In(:...orgIds)',
          {
            payloadDecoderId: id,
            orgIds: allowedOrganisations,
          }
        );
      return await this.findAllWithWhereQueryBuilder(query);
    } else {
      return await this.findAllWithWhere({
        consumers: { payloadDecoder: { id: id } },
      });
    }
  }

  async findAllByDataTargetId(id: number, allowedApplications?: number[]): Promise<ListAllConnectionsResponseDto> {
    if (allowedApplications != undefined) {
      if (allowedApplications.length === 0) {
        return {
          data: [],
          count: 0,
        };
      }
      return await this.findAllWithWhere({
        dataTarget: {
          id,
        },
        application: In(allowedApplications),
      });
    }
    return await this.findAllWithWhere({
      dataTarget: {
        id,
      },
    });
  }

  async findAllByApplicationId(query: ListAllConnectionsQuery): Promise<ListAllConnectionsResponseDto> {
    const result = await this.findAllWithWhere(
      {
        application: {
          id: query.applicationId,
        },
      },
      query.limit,
      query.offset
    );
    if (query.orderOn) {
      this.externalSortResult(query, result.data);
    }

    return result;
  }

  async findAllForApplicationIds(applicationIds: number[]): Promise<DataTargetConnection[]> {
    return (await this.findAllWithWhere({ application: { id: In(applicationIds) } })).data;
  }

  async connectNewIotDevicesToDefaults(iotDevices: IoTDevice[]) {
    const applications = iotDevices.map(d => d.application);
    const uniqueApplications = [...new Map(applications.map(a => [a.id, a])).values()].map(a => a.id);
    const defaultConnections = await this.findAllForApplicationIds(uniqueApplications);

    for (const connection of defaultConnections) {
      connection.consumers
        .filter(c => c.defaultConnection)
        .forEach(c => c.iotDevices.push(...iotDevices.filter(d => d.application.id === connection.application.id)));
      await this.saveConnection(connection);
    }
  }

  async findOne(id: number): Promise<DataTargetConnection> {
    try {
      return await this.repository.findOneOrFail({
        where: { id },
        relations: ["consumers", "dataTarget", "application", "consumers.iotDevices", "consumers.payloadDecoder"],
        loadRelationIds: {
          relations: ["createdBy", "updatedBy"],
        },
      });
    } catch (err) {
      throw new NotFoundException(`Could not find IoTDevicePayloadDecoderDataTargetConnection by id: ${id}`);
    }
  }

  async create(createConnectionDto: CreateDataTargetConnectionDto, userId: number): Promise<DataTargetConnection> {
    const connection = new DataTargetConnection();

    const mapped = await this.mapDtoToConnection(connection, createConnectionDto);
    mapped.createdBy = userId;
    mapped.updatedBy = userId;
    return await this.saveConnection(mapped);
  }

  async update(
    id: number,
    updateConnectionDto: UpdateIoTDevicePayloadDecoderDataTargetConnectionDto,
    userId: number
  ): Promise<DataTargetConnection> {
    let connection;
    try {
      connection = await this.repository.findOneByOrFail({ id });
    } catch (err) {
      throw new NotFoundException(`Could not find IoTDevicePayloadDecoderDataTargetConnection by id: ${id}`);
    }

    const mapped = await this.mapDtoToConnection(connection, updateConnectionDto);
    mapped.updatedBy = userId;
    return this.saveConnection(mapped);
  }

  async findConsumer(consumerId: number): Promise<DataTargetConnectionConsumer> {
    try {
      return await this.consumerRepository.findOneOrFail({
        where: { id: consumerId },
        relations: ["iotDevices", "connection", "connection.application"],
      });
    } catch (err) {
      throw new NotFoundException(`Could not find DataTargetConnectionConsumer by id: ${consumerId}`);
    }
  }

  async appendCopiedDevice(
    consumer: DataTargetConnectionConsumer,
    iotDevice: IoTDevice,
    userId: number
  ): Promise<DataTargetConnection> {
    if (iotDevice.application.id !== consumer.connection?.application?.id) {
      throw new BadRequestException(ErrorCodes.NotSameApplication);
    }
    consumer.iotDevices.push(iotDevice);
    await this.consumerRepository.save(consumer);
    await this.repository.update(consumer.connection.id, { updatedBy: userId });
    return await this.findOne(consumer.connection.id);
  }

  async delete(id: number): Promise<DeleteResult> {
    return await this.repository.delete(id);
  }

  public async saveConnections(connections: DataTargetConnection[], manager?: EntityManager): Promise<void> {
    if (!manager) {
      return this.repository.manager.transaction(m => this.saveConnections(connections, m));
    }
    for (const connection of connections) {
      await this.saveConnection(connection, manager);
    }
  }

  private async saveConnection(
    mappedConnection: DataTargetConnection,
    manager?: EntityManager
  ): Promise<DataTargetConnection> {
    if (!manager) {
      return this.repository.manager.transaction(m => this.saveConnection(mappedConnection, m));
    }
    const newConnection = await manager.save(DataTargetConnection, mappedConnection);
    mappedConnection.consumers.forEach(c => {
      c.connection = newConnection;
    });
    await manager.save(DataTargetConnectionConsumer, mappedConnection.consumers);
    mappedConnection.consumers.forEach(c => (c.connection = null));
    return newConnection;
  }

  private async findAllWithWhere(
    where?: FindOptionsWhere<DataTargetConnection>,
    limit?: number,
    offset?: number,
    sort?: OrderByCondition
  ): Promise<ListAllConnectionsResponseDto> {
    const [result, total] = await this.repository.findAndCount({
      where: where || {},
      take: limit || 1000,
      skip: offset || 0,
      relations: ["consumers", "dataTarget", "application", "consumers.payloadDecoder", "consumers.iotDevices"],
      order: sort,
    });

    return {
      data: result,
      count: total,
    };
  }

  private async findAllWithWhereQueryBuilder(
    query?: SelectQueryBuilder<DataTargetConnection>,
    limit?: number,
    offset?: number,
    sort?: "ASC" | "DESC" | 1 | -1
  ): Promise<ListAllConnectionsResponseDto> {
    const [result, total] = await query
      .limit(limit || 1000)
      .skip(offset || 0)
      .orderBy("connection.id")
      .getManyAndCount();

    return {
      data: result,
      count: total,
    };
  }

  private genDefaultQuery() {
    return this.repository
      .createQueryBuilder("connection")
      .innerJoinAndSelect("connection.consumers", "consumers")
      .innerJoinAndSelect("consumers.iotDevices", "d")
      .leftJoinAndSelect("consumers.payloadDecoder", "pd")
      .innerJoinAndSelect("connection.dataTarget", "dt")
      .innerJoinAndSelect("connection.application", "application")
      .innerJoinAndSelect("d.application", "deviceApp");
  }

  private async mapDtoToConnection(
    connection: DataTargetConnection,
    createConnectionDto: CreateDataTargetConnectionDto
  ): Promise<DataTargetConnection> {
    await this.mapDataTarget(connection, createConnectionDto);
    await this.mapConsumers(connection, createConnectionDto);
    connection.application = await this.applicationService.findOne(createConnectionDto.applicationId);

    if (
      connection.consumers
        .flatMap(c => c.iotDevices)
        .some(x => x.application.belongsTo.id != connection.dataTarget.organization.id)
    ) {
      throw new BadRequestException(ErrorCodes.NotSameApplication);
    }
    // Ensure all devices belong to the same application
    if ([...new Set(connection.consumers.flatMap(c => c.iotDevices).flatMap(d => d.application.id))].length > 1) {
      throw new BadRequestException(ErrorCodes.NotSameApplication);
    }

    return connection;
  }

  private async mapDataTarget(connection: DataTargetConnection, createConnectionDto: CreateDataTargetConnectionDto) {
    try {
      connection.dataTarget = await this.dataTargetService.findOne(createConnectionDto.dataTargetId);
    } catch (err) {
      throw new BadRequestException(`Could not find DataTarget by id: '${createConnectionDto.dataTargetId}'`);
    }
  }

  private async mapConsumers(connection: DataTargetConnection, createConnectionDto: CreateDataTargetConnectionDto) {
    const consumerPromises = createConnectionDto.consumers.map(async c => {
      const consumer = new DataTargetConnectionConsumer();
      await this.mapIoTDevices(consumer, c);
      await this.mapPayloadDecoder(consumer, c);
      consumer.defaultConnection = c.defaultConnection;
      return consumer;
    });
    connection.consumers = await Promise.all(consumerPromises);
  }

  private async mapIoTDevices(
    consumer: DataTargetConnectionConsumer,
    consumerDto: CreateDataTargetConnectionConsumerDto
  ) {
    try {
      consumer.iotDevices = await this.ioTDeviceService.findManyByIds(consumerDto.iotDeviceIds);
    } catch (err) {
      throw new BadRequestException(`Could not find IoT-Device by id: '${consumerDto.iotDeviceIds}'`);
    }
    if (consumer.iotDevices.length === 0) {
      throw new BadRequestException(`Must contain at least one IoTDevice`);
    }
  }

  private async mapPayloadDecoder(
    consumer: DataTargetConnectionConsumer,
    consumerDto: CreateDataTargetConnectionConsumerDto
  ) {
    if (consumerDto.payloadDecoderId !== undefined) {
      if (consumerDto.payloadDecoderId === null) {
        consumer.payloadDecoder = null;
      } else {
        try {
          consumer.payloadDecoder = await this.payloadDecoderService.findOne(consumerDto.payloadDecoderId);
        } catch (err) {
          throw new BadRequestException(`Could not find PayloadDecoder by id: '${consumerDto.payloadDecoderId}'`);
        }
      }
    }
  }

  private externalSortResult(query: ListAllEntitiesDto, result: DataTargetConnection[]) {
    const sortOrder = query.sort.toLowerCase() === "desc" ? -1 : 1;
    if (query.orderOn === "name") {
      result.sort((a, b) => a.dataTarget.name.localeCompare(b.dataTarget.name, "en", { numeric: true }) * sortOrder);
    }
    if (query.orderOn === "payload-decoder") {
      result.forEach(c =>
        c.consumers.sort(
          (a, b) => a.payloadDecoder?.name?.localeCompare(b.payloadDecoder?.name, "en", { numeric: true }) * sortOrder
        )
      );
      result.sort(
        (a, b) =>
          a.consumers[0]?.payloadDecoder.name?.localeCompare(b.consumers[0]?.payloadDecoder?.name, "en", {
            numeric: true,
          }) * sortOrder
      );
    }
    if (query.orderOn === "devices") {
      result.forEach(c => c.consumers.sort((a, b) => (a.iotDevices.length - b.iotDevices.length) * sortOrder));
      result.sort(
        (a, b) =>
          (a.consumers.flatMap(c => c.iotDevices).length - b.consumers.flatMap(c => c.iotDevices).length) * sortOrder
      );
    }
    if (query.orderOn === "isDefault") {
      result.forEach(c => c.consumers.sort((a, b) => (+a.defaultConnection - +b.defaultConnection) * sortOrder));
      result.sort(
        (a, b) =>
          (sum(a.consumers.flatMap(c => +c.defaultConnection)) - sum(b.consumers.flatMap(c => +c.defaultConnection))) *
          sortOrder
      );
    }
  }
}
