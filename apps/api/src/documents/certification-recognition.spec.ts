import { BadRequestException } from '@nestjs/common';
import { DashboardPeriod } from '@repo/types';
import { certificationPeriod, summarizeCertifications } from './certification-recognition';

describe('certification recognition calculations', () => {
  const options = {
    periodicity: 'term' as const,
    periodYear: 2026,
    period: DashboardPeriod.C2,
    includeStudents: true,
    includeRequested: true,
  };
  const record = {
    academy: 'Siemens', issuer: 'Xcelerator', software: 'Tecnomatix', level: '1',
    status: 'completed' as const, studentName: 'Ana López', studentEmail: 'ANA@example.test',
  };

  it.each([
    [DashboardPeriod.C1, '2026-01-01', '2026-05-01', 'enero–abril'],
    [DashboardPeriod.C2, '2026-05-01', '2026-09-01', 'mayo–agosto'],
    [DashboardPeriod.C3, '2026-09-01', '2027-01-01', 'septiembre–diciembre'],
  ])('uses the correct inclusive start and exclusive end for %s', (period, start, end, label) => {
    const range = certificationPeriod({ ...options, period });
    expect(range.start.toISOString()).toBe(`${start}T00:00:00.000Z`);
    expect(range.end.toISOString()).toBe(`${end}T00:00:00.000Z`);
    expect(range.label).toContain(label);
  });

  it('handles annual periods and rejects an invalid term', () => {
    const range = certificationPeriod({ ...options, periodicity: 'annual' });
    expect(range.start.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(range.end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(range.label).toBe('Año 2026');
    expect(() => certificationPeriod({ ...options, period: undefined })).toThrow(BadRequestException);
  });

  it('counts unique students by email while counting certification records separately', () => {
    const summary = summarizeCertifications([
      record,
      { ...record, studentEmail: 'ana@example.test', status: 'requested' },
      { ...record, software: 'Solid Edge', studentEmail: 'ANA@example.test' },
      { ...record, studentEmail: 'luis@example.test', studentName: 'Luis Pérez' },
    ], options);
    expect(summary.totalStudents).toBe(2);
    expect(summary.completed).toBe(3);
    expect(summary.requested).toBe(1);
    expect(summary.breakdown).toEqual([
      { academy: 'Siemens', issuer: 'Xcelerator', software: 'Solid Edge', level: '1', students: 1 },
      { academy: 'Siemens', issuer: 'Xcelerator', software: 'Tecnomatix', level: '1', students: 2 },
    ]);
    expect(summary.students).toEqual([
      { name: 'Ana López', email: 'ana@example.test' },
      { name: 'Luis Pérez', email: 'luis@example.test' },
    ]);
    expect(summarizeCertifications([record], { ...options, includeStudents: false }).students).toBeUndefined();
  });

  it('rejects records that cannot be counted or listed accurately', () => {
    expect(() => summarizeCertifications([{ ...record, studentEmail: '' }], options)).toThrow(BadRequestException);
    expect(() => summarizeCertifications([{ ...record, studentName: '' }], options)).toThrow(BadRequestException);
  });
});
