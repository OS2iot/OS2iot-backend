import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { ComposeAuthGuard } from "@auth/compose-auth.guard";
import { ApplicationAdmin, Read } from "@auth/roles.decorator";
import { RolesGuard } from "@auth/roles.guard";
import { CreateDataTargetConnectionDto } from "@dto/create-data-target-connection.dto";
import { DeleteResponseDto } from "@dto/delete-application-response.dto";
import { AuthenticatedRequest } from "@dto/internal/authenticated-request";
import { ListAllConnectionsResponseDto } from "@dto/list-all-connections-response.dto";
import { UpdateIoTDevicePayloadDecoderDataTargetConnectionDto as UpdateConnectionDto } from "@dto/update-iot-device-payload-decoder-data-target-connection.dto";
import { DataTargetConnection } from "@entities/data-target-connection.entity";
import { ErrorCodes } from "@enum/error-codes.enum";
import { ApplicationAccessScope, checkIfUserHasAccessToApplication } from "@helpers/security-helper";
import { DataTargetConnectionService } from "@services/device-management/data-target-connection.service";
import { IoTDeviceService } from "@services/device-management/iot-device.service";
import { AuditLog } from "@services/audit-log.service";
import { ActionType } from "@entities/audit-log-entry";
import { ApiAuth } from "@auth/swagger-auth-decorator";
import { AppendCopiedDeviceDto } from "@dto/append-copied-device.dto";
import { ListAllConnectionsQuery } from "@dto/list-all-connections.query";

@ApiTags("IoT-Device, PayloadDecoder and DataTarget Connection")
@Controller("iot-device-payload-decoder-data-target-connection")
@UseGuards(ComposeAuthGuard, RolesGuard)
@ApiAuth()
@Read()
@ApiForbiddenResponse()
@ApiUnauthorizedResponse()
export class DataTargetConnectionController {
  constructor(
    private service: DataTargetConnectionService,
    private iotDeviceService: IoTDeviceService
  ) {}

  @Get("byIoTDevice/:id")
  @ApiOperation({
    summary: "Find all connections by IoT-Device id",
  })
  async findByIoTDeviceId(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number
  ): Promise<ListAllConnectionsResponseDto> {
    if (req.user.permissions.isGlobalAdmin) {
      return await this.service.findAllByIoTDeviceId(id);
    } else {
      return await this.service.findAllByIoTDeviceId(id, req.user.permissions.getAllApplicationsWithAtLeastRead());
    }
  }

  @Get("byDataTarget/:id")
  @ApiOperation({
    summary: "Find all connections by DataTarget id",
  })
  async findByDataTargetId(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number
  ): Promise<ListAllConnectionsResponseDto> {
    if (req.user.permissions.isGlobalAdmin) {
      return await this.service.findAllByDataTargetId(id);
    } else {
      const allowed = req.user.permissions.getAllApplicationsWithAtLeastRead();
      return await this.service.findAllByDataTargetId(id, allowed);
    }
  }

  @Get("byApplication")
  @ApiOperation({ summary: "Find all connections by application Id" })
  async findByApplicationId(
    @Req() req: AuthenticatedRequest,
    @Query() query: ListAllConnectionsQuery
  ): Promise<ListAllConnectionsResponseDto> {
    if (req.user.permissions.isGlobalAdmin) {
      return await this.service.findAllByApplicationId(query);
    } else {
      checkIfUserHasAccessToApplication(req, +query.applicationId, ApplicationAccessScope.Read);
      return await this.service.findAllByApplicationId(query);
    }
  }

  @Get(":id")
  @ApiOperation({ summary: "Find one by id" })
  async getById(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number
  ): Promise<DataTargetConnection> {
    if (req.user.permissions.getAllApplicationsWithAtLeastRead().length === 0 && !req.user.permissions.isGlobalAdmin) {
      throw new NotFoundException(ErrorCodes.IdDoesNotExists);
    }
    const connection = await this.service.findOne(id);
    checkIfUserHasAccessToApplication(req, connection.application.id, ApplicationAccessScope.Read);
    return connection;
  }

  @Post()
  @ApplicationAdmin()
  @ApiOperation({
    summary: "Create new connection",
  })
  @ApiBadRequestResponse({
    description: "If one or more of the id's are invalid references.",
  })
  async create(
    @Req() req: AuthenticatedRequest,
    @Body()
    createDto: CreateDataTargetConnectionDto
  ): Promise<DataTargetConnection> {
    try {
      await this.checkUserHasWriteAccessToAllIotDevices(
        createDto.consumers.flatMap(c => c.iotDeviceIds),
        req
      );
      const result = await this.service.create(createDto, req.user.userId);

      AuditLog.success(ActionType.CREATE, DataTargetConnection.name, req.user.userId, result.id);
      return result;
    } catch (err) {
      AuditLog.fail(ActionType.CREATE, DataTargetConnection.name, req.user.userId);
      throw err;
    }
  }

  @Put(":id")
  @ApplicationAdmin()
  @ApiNotFoundResponse({
    description: "If the id of the entity doesn't exist",
  })
  @ApiBadRequestResponse({
    description: "If one or more of the id's are invalid references.",
  })
  async update(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number,
    @Body() updateDto: UpdateConnectionDto
  ): Promise<DataTargetConnection> {
    try {
      await this.checkIfUpdateIsAllowed(updateDto, req, id);
      const result = await this.service.update(id, updateDto, req.user.userId);

      AuditLog.success(ActionType.UPDATE, DataTargetConnection.name, req.user.userId, result.id);
      return result;
    } catch (err) {
      AuditLog.fail(ActionType.UPDATE, DataTargetConnection.name, req.user.userId, id);
      throw err;
    }
  }

  @Put("appendCopiedDevice/:id")
  @ApplicationAdmin()
  @ApiNotFoundResponse({
    description: "If the id of the entity doesn't exist",
  })
  @ApiBadRequestResponse({
    description: "If one or more of the id's are invalid references.",
  })
  async appendCopiedDevice(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) consumerId: number,
    @Body() dto: AppendCopiedDeviceDto
  ): Promise<DataTargetConnection> {
    try {
      const newIotDevice = await this.iotDeviceService.findOne(dto.deviceId);
      checkIfUserHasAccessToApplication(req, newIotDevice.application.id, ApplicationAccessScope.Write);
      const consumer = await this.service.findConsumer(consumerId);
      checkIfUserHasAccessToApplication(req, consumer.connection?.application?.id, ApplicationAccessScope.Write);

      const result = await this.service.appendCopiedDevice(consumer, newIotDevice, req.user.userId);

      AuditLog.success(ActionType.UPDATE, DataTargetConnection.name, req.user.userId, result.id);
      return result;
    } catch (err) {
      AuditLog.fail(ActionType.UPDATE, DataTargetConnection.name, req.user.userId, consumerId);
      throw err;
    }
  }

  @Delete(":id")
  @ApplicationAdmin()
  @ApiNotFoundResponse({
    description: "If the id of the entity doesn't exist",
  })
  async delete(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number
  ): Promise<DeleteResponseDto> {
    try {
      const oldConnection = await this.service.findOne(id);
      await this.checkUserHasWriteAccessToAllIotDevices(
        oldConnection.consumers.flatMap(c => c.iotDevices).map(device => device.id),
        req
      );
      const result = await this.service.delete(id);
      if (result.affected === 0) {
        throw new NotFoundException(ErrorCodes.IdDoesNotExists);
      }
      AuditLog.success(ActionType.DELETE, DataTargetConnection.name, req.user.userId, id);
      return new DeleteResponseDto(result.affected);
    } catch (err) {
      AuditLog.fail(ActionType.DELETE, DataTargetConnection.name, req.user.userId, id);
      throw err;
    }
  }

  private async checkUserHasWriteAccessToAllIotDevices(ids: number[], req: AuthenticatedRequest) {
    const iotDevices = await this.iotDeviceService.findManyByIds(ids);
    iotDevices.forEach(device => {
      checkIfUserHasAccessToApplication(req, device.application.id, ApplicationAccessScope.Write);
    });
  }

  private async checkIfUpdateIsAllowed(updateDto: UpdateConnectionDto, req: AuthenticatedRequest, id: number) {
    checkIfUserHasAccessToApplication(req, updateDto.applicationId, ApplicationAccessScope.Write);
    const oldConnection = await this.service.findOne(id);
    await this.checkUserHasWriteAccessToAllIotDevices(
      updateDto.consumers.flatMap(c => c.iotDeviceIds),
      req
    );
    const oldIds = oldConnection.consumers.flatMap(consumer => consumer.iotDevices).map(x => x.id);
    if (updateDto.consumers.flatMap(consumer => consumer.iotDeviceIds) != oldIds) {
      await this.checkUserHasWriteAccessToAllIotDevices(oldIds, req);
    }
  }
}
