import { z } from 'zod';

const empty = z.strictObject({});
const startTime = z.iso.datetime({ offset: true });
const capacity = z.number().int().positive().max(2_147_483_647);

export const listClassesSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: empty,
});

export const createClassSchema = z.object({
  body: z.strictObject({
    trainerId: z.uuid(),
    name: z.string().min(1),
    startTime,
    capacity,
  }),
  query: empty,
  params: empty,
});

export const patchClassSchema = z.object({
  body: z.strictObject({
    name: z.string().min(1).optional(),
    startTime: startTime.optional(),
    capacity: capacity.optional(),
    status: z.enum(['OPEN', 'CLOSED']).optional(),
  }),
  query: empty,
  params: z.strictObject({ id: z.uuid() }),
});
