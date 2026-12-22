import { Test, TestingModule } from '@nestjs/testing';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { DashboardPeriod } from '@repo/types';

describe('DashboardController', () => {
  let controller: DashboardController;

  const dashboardServiceMock = {
    getEventsDashboard: jest.fn(),
    getProjectsDashboard: jest.fn(),
    getCertificationsDashboard: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [{ provide: DashboardService, useValue: dashboardServiceMock }],
    }).compile();

    controller = module.get<DashboardController>(DashboardController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('passes the certification period and year to the service', async () => {
    const expectedResult = { total: 10 };
    dashboardServiceMock.getCertificationsDashboard.mockResolvedValueOnce(expectedResult);

    const result = await controller.getCertificationsDashboard(DashboardPeriod.C3, '2026');

    expect(result).toEqual(expectedResult);
    expect(dashboardServiceMock.getCertificationsDashboard).toHaveBeenCalledWith(
      DashboardPeriod.C3,
      2026,
    );
    expect(() =>
      controller.getCertificationsDashboard(DashboardPeriod.C1, '2026.5'),
    ).toThrow('year debe ser un numero entero valido');
  });
});
