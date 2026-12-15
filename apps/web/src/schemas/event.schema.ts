import { mongoId } from '@/lib/utils';
import { EventScope, EventType } from '@repo/types';
import { z } from 'zod';

const attendanceSchema = z
  .object({
    totalParticipants: z.number().int().min(0),
    men: z.number().int().min(0),
    women: z.number().int().min(0),
  })
  .optional();

export const eventSchema = z.object({
  name: z.string().min(1, 'El evento debe tener un nombre.'),
  summary: z
    .string()
    .min(1, 'El proyecto debe tener una descripción.')
    .max(500, 'Excede el máximo de 500 carecteres.'),
  startDate: z.date('El evento necesita una fecha de inicio.'),
  endDate: z.date().optional(),
  organization: z.string().optional(),
  location: z.string().min(1, 'El evento debe tener una ubicación.'),
  eventScope: z.enum(EventScope),
  eventType: z.enum(EventType, 'Selecciona el tipo de evento.'),
  isPrivate: z.boolean(),
  acceptsProducts: z.boolean(),
  participants: z.array(mongoId),
  attendance: attendanceSchema,
})
  .refine(
    (data) =>
      !(data.startDate instanceof Date && data.endDate instanceof Date) ||
      data.endDate >= data.startDate,
    {
      message: 'La fecha de término no puede ser anterior a la fecha de inicio',
      path: ['endDate'],
    },
  );
