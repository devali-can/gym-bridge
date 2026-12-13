import { z } from 'zod';

const empty = z.strictObject({});
const timestamp = z.iso.datetime({ offset: true });
const bound = z.union([z.iso.date(), timestamp]);

export const listLogsSchema = z.object({
  body: empty.optional(),
  query: z.strictObject({ from: bound.optional(), to: bound.optional() }),
  params: z.strictObject({ memberId: z.uuid() }),
});

export const createLogSchema = z.object({
  body: z.strictObject({
    exerciseId: z.uuid(),
    setNumber: z.int32().positive(),
    repetitions: z.int32().positive(),
    load: z.number().nonnegative(),
    recordedAt: timestamp.optional(),
  }),
  query: empty,
  params: empty,
});
