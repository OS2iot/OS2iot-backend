import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
import { DataTargetAdmin, Read } from "@auth/roles.decorator";
import { RolesGuard } from "@auth/roles.guard";
import { CreateDataTargetDto } from "@dto/create-data-target.dto";
import { DeleteResponseDto } from "@dto/delete-application-response.dto";
import { AuthenticatedRequest } from "@dto/internal/authenticated-request";
import { ListAllDataTargetsResponseDto } from "@dto/list-all-data-targets-response.dto";
import { ListAllDataTargetsDto } from "@dto/list-all-data-targets.dto";
import { UpdateDataTargetDto } from "@dto/update-data-target.dto";
import { DataTarget } from "@entities/data-target.entity";
import { ErrorCodes } from "@enum/error-codes.enum";
import { checkIfUserHasAccessToOrganization, OrganizationAccessScope } from "@helpers/security-helper";
import { DataTargetService } from "@services/data-targets/data-target.service";
import { AuditLog } from "@services/audit-log.service";
import { ActionType } from "@entities/audit-log-entry";
import { OrganizationService } from "@services/user-management/organization.service";
import { OddkMailInfo } from "@dto/oddk-mail-info.dto";
import { ApiAuth } from "@auth/swagger-auth-decorator";
import { TestDataTargetDto, TestDataTargetResultDto } from "@dto/test-data-target.dto";

@ApiTags("Data Target")
@Controller("data-target")
@UseGuards(ComposeAuthGuard, RolesGuard)
@ApiAuth()
@Read()
@ApiForbiddenResponse()
@ApiUnauthorizedResponse()
export class DataTargetController {
  constructor(
    private dataTargetService: DataTargetService,
    private organizationService: OrganizationService
  ) {}
  @Get()
  @Read()
  @ApiOperation({ summary: "Find all DataTargets" })
  async findAll(
    @Req() req: AuthenticatedRequest,
    @Query() query?: ListAllDataTargetsDto
  ): Promise<ListAllDataTargetsResponseDto> {
    if (query.organizationId) {
      query.organizationId = +query.organizationId;
    }

    if (req.user.permissions.isGlobalAdmin) {
      return await this.dataTargetService.findAndCountAllWithPagination(query, false);
    } else {
      checkIfUserHasAccessToOrganization(req, query.organizationId, [
        OrganizationAccessScope.DataTargetWrite,
        OrganizationAccessScope.ApplicationRead,
      ]);
      const dataTargetAdmin = req.user.permissions.getAllOrganizationsWithDataTargetAdmin();
      let hideSecrets = true;
      if (dataTargetAdmin.includes(query.organizationId)) {
        hideSecrets = false;
      }
      return await this.dataTargetService.findAndCountAllWithPagination(query, hideSecrets);
    }
  }

  @Get(":id")
  @ApiOperation({ summary: "Find DataTarget by id" })
  async findOne(@Req() req: AuthenticatedRequest, @Param("id", new ParseIntPipe()) id: number): Promise<DataTarget> {
    const dataTargetAdmin = req.user.permissions.getAllOrganizationsWithDataTargetAdmin();
    let dataTarget;
    try {
      dataTarget = await this.dataTargetService.findOneWithHasRecentError(id, false);
      if (!dataTargetAdmin.includes(dataTarget.organization.id) && !req.user.permissions.isGlobalAdmin) {
        this.dataTargetService.hideDataTargetSecret(dataTarget);
      }
    } catch (err) {
      throw new NotFoundException(ErrorCodes.IdDoesNotExists);
    }

    try {
      checkIfUserHasAccessToOrganization(req, dataTarget.organization.id, [
        OrganizationAccessScope.DataTargetWrite,
        OrganizationAccessScope.ApplicationRead,
      ]);
      return dataTarget;
    } catch (err) {
      throw err;
    }
  }

  @Post()
  @ApiOperation({ summary: "Create a new DataTargets" })
  @ApiBadRequestResponse()
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() createDataTargetDto: CreateDataTargetDto
  ): Promise<DataTarget> {
    try {
      checkIfUserHasAccessToOrganization(
        req,
        createDataTargetDto.organizationId,
        OrganizationAccessScope.DataTargetWrite
      );
      const dataTarget = await this.dataTargetService.create(createDataTargetDto, req.user.userId);
      AuditLog.success(ActionType.CREATE, DataTarget.name, req.user.userId, dataTarget.id, dataTarget.name);
      return dataTarget;
    } catch (err) {
      AuditLog.fail(ActionType.CREATE, DataTarget.name, req.user.userId);
      throw err;
    }
  }

  @Put(":id")
  @Header("Cache-Control", "none")
  @ApiOperation({ summary: "Update an existing DataTarget" })
  @ApiBadRequestResponse()
  async update(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number,
    @Body() updateDto: UpdateDataTargetDto
  ): Promise<DataTarget> {
    const oldDataTarget = await this.dataTargetService.findOne(id);
    try {
      checkIfUserHasAccessToOrganization(req, oldDataTarget.organization.id, OrganizationAccessScope.DataTargetWrite);
      if (oldDataTarget.organization.id !== updateDto.organizationId) {
        checkIfUserHasAccessToOrganization(req, updateDto.organizationId, OrganizationAccessScope.DataTargetWrite);
      }
    } catch (err) {
      AuditLog.fail(ActionType.UPDATE, DataTarget.name, req.user.userId, oldDataTarget.id, oldDataTarget.name);
      throw err;
    }

    const dataTarget = await this.dataTargetService.update(id, updateDto, req.user.userId);
    AuditLog.success(ActionType.UPDATE, DataTarget.name, req.user.userId, dataTarget.id, dataTarget.name);
    return dataTarget;
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete an existing DataTarget" })
  @ApiBadRequestResponse()
  @DataTargetAdmin()
  async delete(
    @Req() req: AuthenticatedRequest,
    @Param("id", new ParseIntPipe()) id: number
  ): Promise<DeleteResponseDto> {
    try {
      const dt = await this.dataTargetService.findOne(id);
      checkIfUserHasAccessToOrganization(req, dt.organization.id, OrganizationAccessScope.DataTargetWrite);
      const result = await this.dataTargetService.delete(id);

      if (result.affected === 0) {
        throw new NotFoundException(ErrorCodes.IdDoesNotExists);
      }
      AuditLog.success(ActionType.DELETE, DataTarget.name, req.user.userId, id);
      return new DeleteResponseDto(result.affected);
    } catch (err) {
      AuditLog.fail(ActionType.DELETE, DataTarget.name, req.user.userId, id);
      if (err?.status === 403 || err?.status === 400) {
        throw err;
      }
      throw new NotFoundException(err);
    }
  }

  @Get("getOpenDataDkRegistered/:organizationId")
  @ApiOperation({ summary: "Get OpenDataDkRegistered-status for given OrganizationId" })
  @ApiNotFoundResponse()
  @Read()
  async getOpenDataDkRegistered(@Param("organizationId", new ParseIntPipe()) organizationId: number): Promise<boolean> {
    try {
      return (await this.organizationService.findById(organizationId))?.openDataDkRegistered;
    } catch (err) {
      throw new NotFoundException(ErrorCodes.IdDoesNotExists);
    }
  }

  @Put("updateOpenDataDkRegistered/:organizationId")
  @ApiOperation({
    summary:
      "Update the OpenDataDkRegistered to true, for the given OrganizationId - to stop showing the dialog for sending ODDK-mail on creation of new datatargets",
  })
  @ApiNotFoundResponse()
  async updateOpenDataDkRegistered(
    @Req() req: AuthenticatedRequest,
    @Param("organizationId", new ParseIntPipe()) organizationId: number
  ): Promise<boolean> {
    try {
      await this.organizationService.updateOpenDataDkRegistered(organizationId, req.user.userId);
      return true;
    } catch (err) {
      if (err.name == "EntityNotFound") {
        throw new NotFoundException();
      }
      throw err;
    }
  }

  @Post("sendOpenDataDkMail")
  @ApiOperation({ summary: "Send mail for registering datatargets to Open Data DK, for the given OrganizationId" })
  async sendOpenDataDkMail(@Req() req: AuthenticatedRequest, @Body() mailInfoDto: OddkMailInfo): Promise<boolean> {
    await this.dataTargetService.sendOpenDataDkMail(mailInfoDto, req.user.userId);
    await this.organizationService.updateOpenDataDkRegistered(mailInfoDto.organizationId, req.user.userId);
    return true;
  }

  @Post("testDataTarget")
  @ApiOperation({ summary: "Send a ping or test data packet to a data target" })
  async testDataTarget(
    @Req() req: AuthenticatedRequest,
    @Body() testDto: TestDataTargetDto
  ): Promise<TestDataTargetResultDto> {
    const dataTarget = await this.dataTargetService.findOne(testDto.dataTargetId);
    checkIfUserHasAccessToOrganization(req, dataTarget.organization.id, OrganizationAccessScope.ApplicationWrite);
    // Send package
    return await this.dataTargetService.testDataTarget(testDto, dataTarget);
  }
}
