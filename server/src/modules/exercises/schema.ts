import { z } from 'zod';

const empty = z.strictObject({});

export const listExercisesSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: empty,
});

export const createExerciseSchema = z.object({
  body: z.strictObject({ name: z.string().min(1) }),
  query: empty,
  params: empty,
});
