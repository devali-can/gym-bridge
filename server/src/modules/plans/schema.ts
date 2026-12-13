import { z } from 'zod';

const empty = z.strictObject({});
const params = z.strictObject({ memberId: z.uuid() });

export const listPlansSchema = z.object({
  body: empty.optional(),
  query: empty,
  params,
});

const exercises = z.array(z.strictObject({
  exerciseId: z.uuid(),
  position: z.int32(),
  targetSets: z.int32().positive(),
  targetReps: z.int32().positive(),
})).min(1).refine(
  (items) => new Set(items.map(({ position }) => position)).size === items.length,
  'Exercise positions must be unique',
);

export const createPlanSchema = z.object({
  body: z.strictObject({
    startDate: z.iso.date().refine((value) => !value.startsWith('0000')),
    exercises,
  }),
  query: empty,
  params,
});
