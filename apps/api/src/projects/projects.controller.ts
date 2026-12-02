import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { UpdateProjectMemberDto } from './dto/update-project-member.dto';
import { UpdateIndividualParticipantDto } from './dto/update-individual-participant.dto';
import { UpdateProjectLeaderDto } from './dto/update-project-leader.dto';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiUnauthorizedResponse,
  ApiNotFoundResponse,
  ApiTags,
  ApiBadRequestResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { UserRole } from '@repo/types';

type AuthenticatedRequest = {
  user: {
    id: string;
    role: UserRole;
  };
};

@ApiTags('Projects')
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @ApiCreatedResponse({
    description: 'Proyecto creado correctamente.',
    type: CreateProjectDto,
  })
  @ApiUnauthorizedResponse({ description: 'No autorizado o Cookie expirada.' })
  @Post()
  create(@Body() createProjectDto: CreateProjectDto, @Req() req: AuthenticatedRequest) {
    return this.projectsService.create(createProjectDto, req.user.id);
  }

  @ApiAcceptedResponse({
    description: 'Lista de proyectos obtenida correctamente.',
    type: [CreateProjectDto],
  })
  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.projectsService.findAll(req.user.id, req.user.role);
  }

  @ApiAcceptedResponse({ description: 'Proyectos encontrados por dueño.' })
  @ApiUnauthorizedResponse({ description: 'No autorizado o Cookie expirada.' })
  @Get('/by-owner')
  findByOwner(@Req() req: AuthenticatedRequest) {
    return this.projectsService.findByOwner(req.user.id, req.user.role);
  }

  @ApiAcceptedResponse({ description: 'Proyectos encontrados por equipo.' })
  @ApiNotFoundResponse({
    description: 'No hay proyectos con el ID del equipo proporcionado.',
  })
  @Get('/by-team/:teamId')
  findByTeam(@Param('teamId') teamId: string, @Req() req: AuthenticatedRequest) {
    return this.projectsService.findByTeam(teamId, req.user.id, req.user.role);
  }

  @ApiAcceptedResponse({
    description: 'Proyecto obtenido correctamente.',
    type: CreateProjectDto,
  })
  @ApiNotFoundResponse({ description: 'No se encontro el proyecto.' })
  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.projectsService.findOne(id, req.user.id, req.user.role);
  }

  @ApiAcceptedResponse({
    description: 'Proyecto actualizado correctamente.',
    type: UpdateProjectDto,
  })
  @ApiNotFoundResponse({ description: 'No se encontro el proyecto.' })
  @ApiUnauthorizedResponse({ description: 'No autorizado o Cookie expirada.' })
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateProjectDto: UpdateProjectDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.update(
      id,
      updateProjectDto,
      req.user.id,
      req.user.role,
    );
  }

  @Patch(':id/members')
  updateMember(
    @Param('id') id: string,
    @Body() dto: UpdateProjectMemberDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.updateMember(id, dto, req.user.id, req.user.role);
  }

  @Patch(':id/individual-participants')
  updateIndividualParticipant(
    @Param('id') id: string,
    @Body() dto: UpdateIndividualParticipantDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.updateIndividualParticipant(id, dto, req.user.id, req.user.role);
  }

  @Patch(':id/leader')
  updateLeader(
    @Param('id') id: string,
    @Body() dto: UpdateProjectLeaderDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.updateLeader(id, dto.userId, req.user.id, req.user.role);
  }

  @ApiAcceptedResponse({ description: 'Proyecto eliminado correctamente.' })
  @ApiNotFoundResponse({ description: 'No se encontro el proyecto.' })
  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.projectsService.remove(id, req.user.id, req.user.role);
  }

  // =========================================================================
  // PROJECT VALIDATION ENDPOINTS (Simplified 2-step flow)
  // =========================================================================

  /**
   * Endpoint for administrative users to apply the first level of validation.
   */
  @ApiAcceptedResponse({ description: 'First validation applied successfully.' })
  @ApiBadRequestResponse({ description: 'Project is not in COMPLETED status or validation is already active.' })
  @ApiNotFoundResponse({ description: 'Project not found.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized or expired cookie.' })
  @Post(':id/first-validation')
  applyFirstValidation(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.applyFirstValidation(id, req.user.id);
  }

  /**
   * Endpoint for administrative users to cancel the first validation level.
   */
  @ApiAcceptedResponse({ description: 'First validation cancelled successfully.' })
  @ApiBadRequestResponse({ description: 'Project is not in FIRST_VALIDATION status.' })
  @ApiNotFoundResponse({ description: 'Project not found.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized or expired cookie.' })
  @Post(':id/cancel-first-validation')
  cancelFirstValidation(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.cancelFirstValidation(id, req.user.id);
  }

  /**
   * Endpoint for the manager/final account to perform the closure validation.
   */
  @ApiAcceptedResponse({ description: 'Project closed successfully.' })
  @ApiBadRequestResponse({ description: 'Project does not satisfy completion status or lacks first validation.' })
  @ApiNotFoundResponse({ description: 'Project not found.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized or expired cookie.' })
  @Post(':id/close')
  closeProject(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.closeProject(id, req.user.id);
  }

  /**
   * Endpoint to unlock and reopen a closed project.
   */
  @ApiAcceptedResponse({ description: 'Project reopened successfully.' })
  @ApiBadRequestResponse({ description: 'Project is not closed.' })
  @ApiForbiddenResponse({ description: 'Only the user who closed the project can reopen it.' })
  @ApiNotFoundResponse({ description: 'Project not found.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized or expired cookie.' })
  @Post(':id/reopen')
  reopenProject(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.reopenProject(id, req.user.id);
  }

  /**
   * Endpoint for users with close-project permission to hide a project from other views.
   */
  @ApiAcceptedResponse({ description: 'Project hidden successfully.' })
  @ApiBadRequestResponse({ description: 'Project is already hidden.' })
  @ApiForbiddenResponse({ description: 'User is not authorized to hide projects.' })
  @ApiNotFoundResponse({ description: 'Project not found.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized or expired cookie.' })
  @Post(':id/hide')
  hideProject(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.hideProject(id, req.user.id);
  }

  /**
   * Endpoint for users with close-project permission to reveal a previously hidden project.
   */
  @ApiAcceptedResponse({ description: 'Project unhidden successfully.' })
  @ApiBadRequestResponse({ description: 'Project is not hidden.' })
  @ApiForbiddenResponse({ description: 'User is not authorized to unhide projects.' })
  @ApiNotFoundResponse({ description: 'Project not found.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized or expired cookie.' })
  @Post(':id/unhide')
  unhideProject(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.projectsService.unhideProject(id, req.user.id);
  }
}