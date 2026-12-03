import { IActivity, ITeam, Status, TeamMembershipRole, TeamMembershipStatus, UserRole } from '@repo/types';
import { clsx, type ClassValue } from 'clsx';
import { toast } from 'sonner';
import { twMerge } from 'tailwind-merge';
import { z } from 'zod';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getTeamLeaderMembership(team: ITeam) {
  return team.leader
    ? team.memberships.find((membership) => membership.user?._id === team.leader)
    : team.memberships.find((membership) => membership.role === TeamMembershipRole.OWNER);
}

export function canManageTeam(team: ITeam, userId: string, role: UserRole) {
  if (role === UserRole.ADMIN) return true;
  return team.memberships.some((membership) =>
    membership.user?._id === userId &&
    (membership.role === TeamMembershipRole.OWNER ||
      (membership.role === TeamMembershipRole.MEMBER && team.leader === userId)) &&
    (membership.status == null ||
      membership.status.trim().toUpperCase() === TeamMembershipStatus.ACTIVE),
  );
}

/**
 * TRL Rating
 */
export const TRL_QUESTIONS = {
  1: [
    {
      id: 'trl1_basic_principles',
      label: 'Principios básicos observados y reportados',
    },
  ],
  2: [
    {
      id: 'trl2_concept_formulated',
      label: 'Concepto tecnológico y/o aplicación tecnológica formulada',
    },
  ],
  3: [
    {
      id: 'trl3_experimental_proof',
      label: 'Prueba experimental de concepto',
    },
  ],
  4: [
    {
      id: 'trl4_lab_validation',
      label: 'Validación tecnológica a nivel laboratorio.',
    },
  ],
  5: [
    {
      id: 'trl5_relevant_environment',
      label: 'Tecnología validada en condiciones de un entorno relevante',
    },
  ],
  6: [
    {
      id: 'trl6_relevant_demo',
      label: 'Demostración tecnológica en un ambiente relevante',
    },
  ],
  7: [
    {
      id: 'trl7_system_prototype',
      label:
        'Demostración de prototipo en un ambiente operativo real',
    },
  ],
  8: [
    {
      id: 'trl8_system_complete',
      label: 'Sistema completo y evaluado',
    },
  ],
  9: [
    {
      id: 'trl9_system_operational',
      label: 'Sistema probado y terminado en entorno operacional',
    },
  ],
} as const;

export function calculateTRL(answers: Record<string, boolean>): number {
  let trl = 0;

  for (let level = 1; level <= 9; level++) {
    const questions = TRL_QUESTIONS[level as keyof typeof TRL_QUESTIONS];

    const passed = questions.every((q) => answers[q.id] === true);
    if (passed) trl = level;
    else break;
  }

  return trl;
}

/**
 * Zod Schema Validations
 */
// MongoID regex
export const mongoId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'No es una opción válida');

export const isCompletedActivityStatus = (status?: string): boolean => {
  return status === Status.COMPLETED || status === 'Completada';
};

// Calculate progress
export const calculateProgress = (activities?: IActivity[]) => {
  if (!activities || activities.length === 0) return 0;
  const totalActivities = activities.length;
  const completedActivities = activities.filter(
    (a) => isCompletedActivityStatus(a.status),
  );
  const progress = Math.round(
    (completedActivities.length / totalActivities) * 100,
  );
  return progress;
};

// Concatenate strings separated by commas
export const concatWithCommaAndDot = (words: string[]) => {
  return words.map(String).join(', ') + '.';
};

export const copyValue = (value: string) => {
  navigator.clipboard.writeText(value);
  toast.success('Copiado al portapapeles');
};

export const formatFileSize = (bytes: number, decimals = 2): string => {
  if (bytes === 0) return '0 B';

  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];

  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = bytes / Math.pow(k, i);

  return `${parseFloat(value.toFixed(decimals))} ${sizes[i]}`;
};

export const getBaseUrlBasedOnRole = (userRole: string) => {
  const baseUrl = userRole === UserRole.ADMIN ? '/admin' : '/user';
  return baseUrl;
};

/**
 * Trims a file name from the middle if it exceeds a number of characters.
 * Keeps the first and last characters, joined by '...'.
 * @param {string} fileName - The file name to trim.
 * @param {number} [maxLength=50] - The maximum allowed length of the file name.
 * @returns {string} The trimmed file name.
 */
export function trimFileNameMiddle(
  fileName: string,
  maxLength: number = 50,
): string {
  if (fileName.length <= maxLength) return fileName;
  const keepLength = Math.floor((maxLength - 3) / 2);
  const start = fileName.slice(0, keepLength + 1);
  const end = fileName.slice(-keepLength);
  return `${start}...${end}`;
}

export const uteqEmailRegex = /^[A-Za-z0-9._%+-]+@uteq\.edu\.mx$/i;

/**
 *
 * @param startDate
 * @param endDate
 * @returns formatted date period in the format "d 'de' MMMM 'de' yyyy" if the years are different, or "d 'de' MMMM" if
 * they are the same, followed by "al d 'de' MMMM 'de' yyyy"
 *
 */
export const formatDatePeriod = (startDate: Date, endDate: Date): string => {
  const startYear = new Date(startDate).getFullYear();
  const endYear = new Date(endDate).getFullYear();
  const sameYear = startYear === endYear;

  const startFormat = sameYear ? "d 'de' MMMM" : "d 'de' MMMM 'de' yyyy";
  return `${format(startDate, startFormat, { locale: es })} al ${format(endDate, "d 'de' MMMM 'de' yyyy", { locale: es })}`;
};
