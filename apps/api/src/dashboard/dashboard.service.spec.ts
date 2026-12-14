import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DashboardService } from './dashboard.service';
import { Event } from '../schemas/event.schema';
import { User } from '../schemas/user.schema';
import { Team } from '../schemas/team.schema';
import { Project } from '../schemas/project.schema';
import { Certification } from '../certifications/certification.schema';
import { DashboardPeriod, UserType } from '@repo/types';

describe('DashboardService', () => {
  let service: DashboardService;

  const eventModelMock = {
    find: jest.fn(),
    aggregate: jest.fn(),
  };

  const userModelMock = {
    collection: { name: 'users' },
  };

  const teamModelMock = {
    collection: { name: 'teams' },
  };

  const projectModelMock = {
    countDocuments: jest.fn(),
    aggregate: jest.fn(),
  };

  const certificationModelMock = { aggregate: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getModelToken(Event.name), useValue: eventModelMock },
        { provide: getModelToken(User.name), useValue: userModelMock },
        { provide: getModelToken(Team.name), useValue: teamModelMock },
        { provide: getModelToken(Project.name), useValue: projectModelMock },
        { provide: getModelToken(Certification.name), useValue: certificationModelMock },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('counts certifications and distinct teacher advisors by academy for the selected period', async () => {
    certificationModelMock.aggregate.mockResolvedValue([{
      total: [{ count: 5 }],
      advisors: [{ count: 2 }],
      academies: [{ _id: 'Siemens', count: 3 }, { _id: 'Checkpoint', count: 2 }],
    }]);
    const result = await service.getCertificationsDashboard(DashboardPeriod.C2, 2026);
    expect(result.kpis).toEqual({ totalCertifications: 5, totalAdvisors: 2 });
    expect(result.dateRange).toEqual({
      startDate: new Date('2026-05-01T00:00:00.000Z'),
      endDate: new Date('2026-08-31T23:59:59.999Z'),
    });
    expect(result.academies).toEqual([{ name: 'Siemens', count: 3 }, { name: 'Checkpoint', count: 2 }]);
    const pipeline = certificationModelMock.aggregate.mock.calls[0][0];
    expect(pipeline[0]).toEqual({ $match: { issueDate: { $gte: new Date('2026-05-01T00:00:00.000Z'), $lt: new Date('2026-09-01T00:00:00.000Z') } } });
    expect(pipeline[1]).toEqual({ $project: { advisor: 1, user: 1, academy: 1 } });
    expect(pipeline[2].$facet.advisors).toEqual(expect.arrayContaining([
      { $group: { _id: { $ifNull: ['$advisor', '$user'] } } },
      { $match: { 'advisor.type': UserType.MAESTRO } },
    ]));
  });

  it('returns zero certification metrics for an empty period and rejects invalid periods', async () => {
    certificationModelMock.aggregate.mockResolvedValue([{ total: [], advisors: [], academies: [] }]);
    expect(await service.getCertificationsDashboard(DashboardPeriod.C3, 2026)).toMatchObject({ kpis: { totalCertifications: 0, totalAdvisors: 0 }, academies: [] });
    await expect(service.getCertificationsDashboard('invalid' as DashboardPeriod, 2026)).rejects.toThrow('period debe ser C1, C2 o C3');
  });

  it.each([
    [DashboardPeriod.C1, '2026-01-01T00:00:00.000Z', '2026-05-01T00:00:00.000Z'],
    [DashboardPeriod.C2, '2026-05-01T00:00:00.000Z', '2026-09-01T00:00:00.000Z'],
    [DashboardPeriod.C3, '2026-09-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'],
  ])('uses UTC date boundaries for %s', async (period, start, end) => {
    certificationModelMock.aggregate.mockResolvedValue([{ total: [], advisors: [], academies: [] }]);
    await service.getCertificationsDashboard(period, 2026);
    expect(certificationModelMock.aggregate.mock.calls[0][0][0]).toEqual({
      $match: { issueDate: { $gte: new Date(start), $lt: new Date(end) } },
    });
  });

  it('filters excluded memberships and returns per-project participant totals', async () => {
    projectModelMock.countDocuments.mockResolvedValue(3);
    projectModelMock.aggregate.mockResolvedValue([
      { _id: UserType.ESTUDIANTE, count: 4 },
      { _id: UserType.MAESTRO, count: 2 },
    ]);

    const result = await service.getProjectsDashboard(DashboardPeriod.C1, 2026);
    expect(result.kpis).toEqual({
      totalProjects: 3,
      studentsInProjects: 4,
      teachersInProjects: 2,
    });
    const pipeline = projectModelMock.aggregate.mock.calls[0][0];
    expect(pipeline).toEqual(expect.arrayContaining([
      expect.objectContaining({
        $addFields: expect.objectContaining({
          activeMemberships: {
            $filter: {
              input: { $ifNull: ['$teamDoc.memberships', []] },
              as: 'membership',
              cond: {
                $and: [
                  {
                    $or: [
                      { $eq: [{ $type: '$$membership.status' }, 'missing'] },
                      { $eq: [{ $toUpper: { $trim: { input: { $ifNull: ['$$membership.status', ''] } } } }, 'ACTIVE'] },
                    ],
                  },
                  {
                    $or: [
                      { $eq: ['$$membership.user', '$owner'] },
                      { $not: [{ $in: ['$$membership._id', { $ifNull: ['$excludedTeamMemberships', []] }] }] },
                    ],
                  },
                ],
              },
            },
          },
        }),
      }),
    ]));
  });
});
