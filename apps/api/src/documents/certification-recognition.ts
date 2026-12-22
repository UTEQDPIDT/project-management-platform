import { BadRequestException } from '@nestjs/common';
import { DashboardPeriod } from '@repo/types';
import { DASHBOARD_PERIOD_RANGES } from '../dashboard/constants/dashboard-period-range.const';

export type CertificationRecognitionOptions = {
  periodicity: 'annual' | 'term';
  periodYear: number;
  period?: DashboardPeriod;
  includeStudents: boolean;
  includeRequested: boolean;
};

export type CertificationRecognitionContent = {
  issuedAt: Date;
  folio: string;
  year: number;
  userName: string;
  userTitle: string;
  division: string;
  periodLabel: string;
  totalStudents: number;
  completed: number;
  requested: number;
  includeRequested: boolean;
  academies: string[];
  breakdown: { academy: string; issuer: string; software: string; level: string; students: number }[];
  students?: { name: string; email: string }[];
};

type CertificationRow = {
  academy: string;
  issuer: string;
  software: string;
  level: string;
  status: 'completed' | 'requested';
  studentEmail?: string;
  studentName?: string;
};

export function certificationPeriod(options: CertificationRecognitionOptions) {
  if (!Number.isInteger(options.periodYear) || options.periodYear < 1900 || options.periodYear > 9999) {
    throw new BadRequestException('Selecciona un año válido para el periodo.');
  }
  if (options.periodicity !== 'annual' && options.periodicity !== 'term') {
    throw new BadRequestException('Selecciona una periodicidad válida.');
  }
  const range = options.periodicity === 'term' && options.period
    ? DASHBOARD_PERIOD_RANGES[options.period]
    : undefined;
  if (options.periodicity === 'term' && !range) {
    throw new BadRequestException('Selecciona un cuatrimestre válido.');
  }
  const startMonth = range?.startMonth ?? 0;
  const endMonth = range?.endMonth ?? 11;
  const labels = ['enero–abril', 'mayo–agosto', 'septiembre–diciembre'];
  return {
    start: new Date(Date.UTC(options.periodYear, startMonth, 1)),
    end: new Date(Date.UTC(options.periodYear, endMonth + 1, 1)),
    label: range
      ? `Cuatrimestre ${labels[startMonth / 4]} ${options.periodYear}`
      : `Año ${options.periodYear}`,
  };
}

export function summarizeCertifications(
  records: CertificationRow[],
  options: CertificationRecognitionOptions,
) {
  const students = new Map<string, { name: string; email: string }>();
  const groups = new Map<string, { academy: string; issuer: string; software: string; level: string; emails: Set<string> }>();
  let completed = 0;
  let requested = 0;
  for (const record of records) {
    const email = record.studentEmail?.trim().toLowerCase();
    if (!email || (options.includeStudents && !record.studentName?.trim())) {
      throw new BadRequestException('Una certificación incluida no tiene el nombre o correo del estudiante necesario para la constancia.');
    }
    if (!students.has(email)) students.set(email, { name: record.studentName?.trim() || '', email });
    const key = JSON.stringify([record.academy, record.issuer, record.software, record.level]);
    let group = groups.get(key);
    if (!group) {
      group = { academy: record.academy, issuer: record.issuer, software: record.software, level: record.level, emails: new Set() };
      groups.set(key, group);
    }
    group.emails.add(email);
    if (record.status === 'completed') completed++;
    else requested++;
  }
  return {
    totalStudents: students.size,
    completed,
    requested,
    academies: [...new Set(records.map((record) => record.academy))].sort((a, b) => a.localeCompare(b, 'es')),
    breakdown: [...groups.values()]
      .sort((a, b) => a.academy.localeCompare(b.academy, 'es') || a.issuer.localeCompare(b.issuer, 'es') || a.software.localeCompare(b.software, 'es') || a.level.localeCompare(b.level, 'es'))
      .map(({ emails, ...group }) => ({ ...group, students: emails.size })),
    students: options.includeStudents
      ? [...students.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.email.localeCompare(b.email))
      : undefined,
  };
}
