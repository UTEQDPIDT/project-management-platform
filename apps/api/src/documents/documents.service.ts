import {BadRequestException, ConflictException, Injectable, Logger, NotFoundException,} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { EntityType, ProjectStatus, ProjectValidation, RecognitionType, Status, TeamsGrade, UserRole, UserType } from '@repo/types';
import { Connection, Model, mongo, Types } from 'mongoose';
import { hasProjectCollaborationAccess } from '../common/security/project-collaboration.helper';
import { Activity } from '../schemas/activities.schema';
import { Project } from '../schemas/project.schema';
import { User } from '../schemas/user.schema';
import { Recognition } from './document.schema';
import { CreateRecognitionDto, UpdateRecognitionDto } from './dto/recognition.dto';
import { RecognitionContent, renderRecognition, renderCertificationRecognition } from './recognition-pdf';
import { renderRecognitionDocx } from './recognition-docx';
import { Certification } from '../certifications/certification.schema';
import { certificationPeriod, CertificationRecognitionOptions, summarizeCertifications } from './certification-recognition';

@Injectable()
export class DocumentsService {
  private readonly bucket: mongo.GridFSBucket;
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @InjectConnection() connection: Connection,
    @InjectModel(Recognition.name) private readonly recognitions: Model<Recognition>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Project.name) private readonly projects: Model<Project>,
    @InjectModel(Activity.name) private readonly activities: Model<Activity>,
    @InjectModel(Certification.name) private readonly certifications: Model<Certification>,
  ) {
    this.bucket = new mongo.GridFSBucket(connection.db, { bucketName: 'recognitions' });
  }

  private readonly id = (value: unknown): string | null => {
    if (!value) return null;
    if (typeof value === 'string') return value;
    if (value instanceof Types.ObjectId) return value.toHexString();
    if (typeof value === 'object' && '_id' in value) return this.id(value._id);
    return null;
  };

  private validId(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Identificador inválido.');
  }

  async teachers() {
    return this.users.find({ type: UserType.MAESTRO })
      .select('givenName familyName email')
      .sort({ givenName: 1, familyName: 1 }).lean();
  }

  async eligibleProjects(userId: string) {
    this.validId(userId);
    const user = await this.users.findOne({ _id: userId, type: UserType.MAESTRO });
    if (!user) throw new NotFoundException('Docente no encontrado.');
    const projects = await this.projects
      .find({ validationStatus: { $ne: ProjectValidation.UNDER_REVIEW } })
      .select('name owner team excludedTeamMemberships individualParticipants validationStatus')
      .populate({ path: 'team', select: 'memberships' });
    return projects
      .filter((project) =>
        project.validationStatus !== ProjectValidation.UNDER_REVIEW &&
        hasProjectCollaborationAccess(project, userId, UserRole.USER, this.id),
      )
      .map((project) => ({ _id: project._id, name: project.name }));
  }

  async list() {
    const recognitions = await this.recognitions.find().select('-fileId').sort({ issuedAt: -1 }).lean();
    const projectIds = [...new Set(recognitions.flatMap((recognition) => recognition.projectId ? [recognition.projectId.toString()] : []))];
    const projects = projectIds.length ? await this.projects.find({ _id: { $in: projectIds } }).select('team').lean() : [];
    const projectTeams = new Map(projects.map((project) => [project._id.toString(), Boolean(project.team)]));
    return recognitions.map((recognition) => ({
      ...recognition,
      hasTeam: recognition.projectId ? projectTeams.get(recognition.projectId.toString()) ?? null : null,
    }));
  }

  private certificationOptions(source: {
    periodicity?: 'annual' | 'term';
    periodYear?: number;
    period?: CertificationRecognitionOptions['period'];
    includeStudents?: boolean;
    includeRequested?: boolean;
  }): CertificationRecognitionOptions {
    if (!source.periodicity || source.periodYear === undefined) {
      throw new BadRequestException('Selecciona la periodicidad y el año.');
    }
    const options = {
      periodicity: source.periodicity,
      periodYear: source.periodYear,
      period: source.period,
      includeStudents: source.includeStudents ?? false,
      includeRequested: source.includeRequested ?? false,
    };
    certificationPeriod(options);
    return options;
  }

  private async buildCertificationContent(
    userId: string,
    issuedAt: Date,
    folio: string,
    year: number,
    options: CertificationRecognitionOptions,
  ) {
    this.validId(userId);
    const user = await this.users.findOne({ _id: userId, type: UserType.MAESTRO })
      .populate('division', 'name');
    if (!user) throw new NotFoundException('Docente no encontrado.');
    const userName = [user.givenName, user.familyName].filter(Boolean).join(' ');
    if (!userName) throw new BadRequestException('El docente no tiene nombre registrado.');
    const period = certificationPeriod(options);
    const records = await this.certifications.find({
      advisor: new Types.ObjectId(userId),
      issueDate: { $gte: period.start, $lt: period.end },
      status: { $in: options.includeRequested ? ['completed', 'requested'] : ['completed'] },
    }).select('academy issuer software level status studentName studentEmail').lean();
    const content = {
      issuedAt, folio, year, userName,
      userTitle: user.title || '',
      division: user.division?.name || '',
      periodLabel: period.label,
      includeRequested: options.includeRequested,
      ...summarizeCertifications(records, options),
    };
    return { user, userName, content };
  }

  async getFile(id: string): Promise<Buffer> {
    this.validId(id);
    const recognition = await this.recognitions.findById(id);
    if (!recognition) throw new NotFoundException('Constancia no encontrada.');
    const chunks: Buffer[] = [];
    for await (const chunk of this.bucket.openDownloadStream(recognition.fileId)) {
      if (!Buffer.isBuffer(chunk)) throw new Error('El archivo de constancia contiene datos inválidos.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  private async buildContent(params: {
    userId: string;
    projectId: string;
    issuedAt: Date;
    folio: string;
    year: number;
    recognitionType: RecognitionType;
    useTeamRoles?: boolean;
    customUserName?: string;
    customHours?: number;
    checkEligibility?: boolean;
  }) {
    const {
      userId, projectId, issuedAt, folio, year, recognitionType,
      customUserName, customHours, useTeamRoles = false, checkEligibility = true,
    } = params;

    this.validId(userId);
    this.validId(projectId);
    const user = await this.users.findOne({ _id: userId, type: UserType.MAESTRO });
    if (!user) throw new NotFoundException('Docente no encontrado.');
    const project = await this.projects.findById(projectId)
      .populate({ path: 'team', select: 'teamName memberships grade leader' })
      .populate('program')
      .populate('impactAreas prioritiesPND sustainableObjectives innovationLines innovationLinesSubcategories');
    if (!project) throw new NotFoundException('Proyecto no encontrado.');
    if (checkEligibility && (
      project.validationStatus === ProjectValidation.UNDER_REVIEW ||
      !hasProjectCollaborationAccess(project, userId, UserRole.USER, this.id))) {
      throw new BadRequestException('El proyecto no es elegible para este docente.');
    }

    const activities = await this.activities.find({ entityId: project._id, entityType: EntityType.PROJECT }).lean();
    const progress = activities.length
      ? Math.round(100 * activities.filter((a) => a.status === Status.COMPLETED).length / activities.length)
      : 0;

    const userName = customUserName || [user.givenName, user.familyName].filter(Boolean).join(' ');
    if (!userName) throw new BadRequestException('El docente no tiene nombre registrado.');

    const projectLeaderId = project.leader === undefined
      ? this.id(project.owner)
      : this.id(project.leader);
    let userTeamMembership = projectLeaderId === userId
      ? 'Líder de Proyecto'
      : 'Miembro Desarrollador de Proyecto';
    let defaultHours = projectLeaderId === userId ? 6 : 3;
    const team = project.team;
    const isTeamMember = team?.memberships?.some((membership) =>
      this.id(membership.user) === userId &&
      (membership.status == null || membership.status.trim().toUpperCase() === 'ACTIVE') &&
      (this.id(project.owner) === userId ||
        !(project.excludedTeamMemberships ?? []).some((excluded) => this.id(excluded) === this.id(membership._id))),
    );
    if (team && isTeamMember && useTeamRoles) {
      const leaderId = this.id(team.leader) ??
        this.id(team.memberships.find((membership) => membership.role === 'OWNER')?.user);
      const isTeamLeader = leaderId === userId;
      const grade = team.grade ?? TeamsGrade.GRUPO_DE_INVESTIGACION;
      switch (grade) {
        case TeamsGrade.GRUPO_DE_INVESTIGACION:
          userTeamMembership = isTeamLeader ? 'Líder de Grupo de Investigación' : 'Miembro de Grupo de Investigación';
          break;
        case TeamsGrade.EQUIPO_DE_ESTUDIANTES:
          userTeamMembership = 'Asesor de Proyecto';
          break;
        case TeamsGrade.SIN_GRADO:
          userTeamMembership = isTeamLeader ? 'Líder de equipo' : 'Miembro de equipo';
          break;
        default:
          throw new BadRequestException('El equipo tiene un grado no reconocido para la constancia.');
      }
      defaultHours = isTeamLeader && grade !== TeamsGrade.EQUIPO_DE_ESTUDIANTES ? 6 : 3;
    }

    const activeTeamMembers = await this.getProjectParticipants(project);

    const names = (values: { name: string }[] | undefined) => (values || []).map((v) => v.name);
    const statusLabels: Record<ProjectStatus, string> = {
      [ProjectStatus.PENDING]: 'Pendiente',
      [ProjectStatus.IN_PROGRESS]: 'En progreso',
      [ProjectStatus.COMPLETED]: 'Completado',
      [ProjectStatus.CLOSED]: 'Cerrado',
    };

    const content: RecognitionContent = {
      recognitionType,
      issuedAt,
      folio,
      year,
      userName,
      userTitle: user.title || '',
      userTeamMembership,
      projectName: project.name,
      objective: project.objective,
      projectStatus: statusLabels[project.status] || project.status,
      progress,
      organization: project.organization || '',
      program: typeof project.program === 'string'
        ? project.program
        : (project.program && typeof project.program === 'object' && 'name' in project.program
          ? (project.program as any).name
          : ''),
      trlRating: project.trlRating || 0,
      impactLevel: project.impactLevel || '',
      startDate: project.startDate,
      endDate: project.endDate,
      impacts: names(project.impactAreas),
      sustainability: names(project.sustainableObjectives),
      priorities: names(project.prioritiesPND),
      lines: names(project.innovationLines),
      subcategories: names(project.innovationLinesSubcategories),
      activeTeamMembers,
      team: project.team ? (project.team as any).teamName : undefined,
      activities: activities.map((a) => ({ name: a.name, status: a.status, dueDate: a.dueDate })),
      customHours: customHours || defaultHours,
    };

    return { user, project, userName, content };
  }

  private async prepare(
    userId: string,
    projectId: string,
    issuedAt: Date,
    folio: string,
    year: number,
    recognitionType: RecognitionType = RecognitionType.CONSTANCIA,
    customUserName?: string,
    customHours?: number,
    useTeamRoles = false,
  ) {
    const { user, project, userName, content } = await this.buildContent({
      userId, projectId, issuedAt, folio, year, recognitionType, customUserName, customHours, useTeamRoles,
    });
    const pdf = await renderRecognition(content);
    return { user, project, userName, pdf, recognitionType, customUserName, customHours };
  }

  async getFileDocx(id: string): Promise<Buffer> {
    this.validId(id);
    const recognition = await this.recognitions.findById(id);
    if (!recognition) throw new NotFoundException('Constancia no encontrada.');

    if (recognition.recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES) {
      const { content } = await this.buildCertificationContent(
        recognition.userId.toString(), recognition.issuedAt, recognition.folio, recognition.year,
        this.certificationOptions(recognition),
      );
      return renderRecognitionDocx(content);
    }
    if (!recognition.projectId) throw new BadRequestException('La constancia no tiene proyecto.');
    const { content } = await this.buildContent({
      userId: recognition.userId.toString(),
      projectId: recognition.projectId.toString(),
      issuedAt: recognition.issuedAt,
      folio: recognition.folio,
      year: recognition.year,
      recognitionType: recognition.recognitionType || RecognitionType.CONSTANCIA,
      customUserName: recognition.customUserName,
      customHours: recognition.customHours,
      useTeamRoles: recognition.useTeamRoles ?? false,
      checkEligibility: false, // downloading an existing document shouldn't fail if eligibility changed
    });

    return renderRecognitionDocx(content);
  }

  private async getProjectParticipants(project: Project): Promise<{ name: string; type: string }[]> {
    const excluded = new Set((project.excludedTeamMemberships ?? []).map(this.id));
    const ownerId = this.id(project.owner);
    const memberships = (project.team?.memberships ?? []).filter((membership) =>
      (membership.status == null || membership.status.trim().toUpperCase() === 'ACTIVE') &&
      (this.id(membership.user) === ownerId || !excluded.has(this.id(membership._id))),
    );
    const userIds = project.team
      ? memberships.map(m => m.user)
      : [project.owner, ...(project.individualParticipants ?? [])];
    const users = await this.users.find({ _id: { $in: userIds } }).select('givenName familyName type');
    const userMap = new Map(users.map(u => [u._id.toString(), u]));
    return [...new Set(userIds.map(this.id).filter((id): id is string => id !== null))]
      .flatMap((id) => {
        const user = userMap.get(id);
        if (!user?.givenName || !user.familyName) return [];
        return [{
          name: `${user.givenName} ${user.familyName}`,
          type: typeof user.type === 'string' ? user.type.toLowerCase() : 'tipo no especificado',
        }];
      });
  }

  private async upload(pdf: Buffer): Promise<Types.ObjectId> {
    const stream = this.bucket.openUploadStream('constancia.pdf', {
      contentType: 'application/pdf',
    });
    await new Promise<void>((resolve, reject) => {
      stream.on('finish', resolve);
      stream.on('error', reject);
      stream.end(pdf);
    });
    return stream.id;
  }

  private async cleanup(fileId: Types.ObjectId) {
    try {
      await this.bucket.delete(fileId);
    } catch (error) {
      this.logger.error(`No se pudo eliminar el archivo de constancia ${fileId.toHexString()}`, error);
    }
  }

  async create(dto: CreateRecognitionDto) {
    const issuedAt = new Date();
    const year = Number(new Intl.DateTimeFormat('en', {
      year: 'numeric', timeZone: 'America/Mexico_City',
    }).format(issuedAt));
    const folio = dto.folio.toUpperCase();
    const recognitionType = dto.recognitionType || RecognitionType.CONSTANCIA;

    if (recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES) {
      const options = this.certificationOptions(dto);
      const { user, userName, content } = await this.buildCertificationContent(dto.userId, issuedAt, folio, year, options);
      const pdf = await renderCertificationRecognition(content);
      const fileId = await this.upload(pdf);
      try {
        return await this.recognitions.create({
          userId: user._id, userName, userEmail: user.email, userAvatarUrl: user.avatarUrl,
          issuedAt, folio, year, fileId, recognitionType, ...options,
        });
      } catch (error) {
        await this.cleanup(fileId);
        if (error instanceof Error && 'code' in error && error.code === 11000) {
          throw new ConflictException('El folio ya existe para este año.');
        }
        throw error;
      }
    }
    if (!dto.projectId) throw new BadRequestException('Selecciona un proyecto.');
    const { user, project, userName, pdf, customUserName, customHours } = await this.prepare(
      dto.userId,
      dto.projectId,
      issuedAt,
      folio,
      year,
      recognitionType,
      dto.customUserName,
      dto.customHours,
      dto.useTeamRoles ?? false,
    );
    const fileId = await this.upload(pdf);
    try {
      return await this.recognitions.create({
        userId: user._id,
        userName,
        userEmail: user.email,
        userAvatarUrl: user.avatarUrl,
        projectId: project._id,
        projectName: project.name,
        issuedAt,
        folio,
        year,
        fileId,
        recognitionType,
        customUserName,
        customHours,
        useTeamRoles: dto.useTeamRoles ?? false,
      });
    } catch (error) {
      await this.cleanup(fileId);
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('El folio ya existe para este año.');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateRecognitionDto) {
    return this.replace(id, dto);
  }

  async refresh(id: string) {
    return this.replace(id);
  }

  private async replace(id: string, dto?: UpdateRecognitionDto) {
    this.validId(id);
    const existing = await this.recognitions.findById(id);
    if (!existing) throw new NotFoundException('Constancia no encontrada.');

    const recognitionType = dto?.recognitionType || existing.recognitionType || RecognitionType.CONSTANCIA;
    if ((recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES) !==
        (existing.recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES)) {
      throw new BadRequestException('No se puede cambiar entre constancias de proyecto y de certificaciones.');
    }
    const folio = dto?.folio ? dto.folio.toUpperCase() : existing.folio;
    const useTeamRoles = dto?.useTeamRoles ?? existing.useTeamRoles ?? false;

    if (recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES) {
      const options = this.certificationOptions({
        periodicity: dto?.periodicity ?? existing.periodicity,
        periodYear: dto?.periodYear ?? existing.periodYear,
        period: dto?.period ?? existing.period,
        includeStudents: dto?.includeStudents ?? existing.includeStudents,
        includeRequested: dto?.includeRequested ?? existing.includeRequested,
      });
      const { user, userName, content } = await this.buildCertificationContent(
        existing.userId.toString(), existing.issuedAt, folio, existing.year, options,
      );
      const fileId = await this.upload(await renderCertificationRecognition(content));
      let updated: Recognition | null;
      try {
        updated = await this.recognitions.findOneAndUpdate(
          { _id: id, fileId: existing.fileId },
          { userName, userEmail: user.email, userAvatarUrl: user.avatarUrl, folio, fileId, ...options },
          { new: true, runValidators: true },
        );
        if (!updated) throw new ConflictException('La constancia fue modificada por otro usuario. Actualice la página.');
      } catch (error) {
        await this.cleanup(fileId);
        if (error instanceof Error && 'code' in error && error.code === 11000) {
          throw new ConflictException('El folio ya existe para este año.');
        }
        throw error;
      }
      await this.cleanup(existing.fileId);
      return updated;
    }
    if (!existing.projectId) throw new BadRequestException('La constancia no tiene proyecto.');
    const { user, project, userName, pdf } = await this.prepare(
      existing.userId.toString(),
      existing.projectId.toString(),
      existing.issuedAt,
      folio,
      existing.year,
      recognitionType,
      dto?.customUserName || existing.customUserName,
      dto?.customHours || existing.customHours,
      useTeamRoles,
    );
    const fileId = await this.upload(pdf);
    let updated: Recognition | null;
    try {
      const updateData: Record<string, unknown> = {
        userId: existing.userId,
        userName,
        userEmail: user.email,
        userAvatarUrl: user.avatarUrl,
        projectId: existing.projectId,
        projectName: project.name,
        fileId,
        recognitionType,
        useTeamRoles,
      };
      if (dto) {
        updateData.folio = folio;
        updateData.customUserName = dto.customUserName;
        updateData.customHours = dto.customHours;
      }
      updated = await this.recognitions.findOneAndUpdate(
        { _id: id, fileId: existing.fileId },
        updateData,
        { new: true },
      );
      if (!updated) throw new ConflictException('La constancia fue modificada por otro usuario. Actualice la página.');
    } catch (error) {
      await this.cleanup(fileId);
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('El folio ya existe para este año.');
      }
      throw error;
    }
    await this.cleanup(existing.fileId);
    return updated;
  }

  async delete(id: string) {
    this.validId(id);
    const recognition = await this.recognitions.findByIdAndDelete(id);
    if (!recognition) throw new NotFoundException('Documento no encontrado.');
    await this.cleanup(recognition.fileId);
    return recognition;
  }
}

