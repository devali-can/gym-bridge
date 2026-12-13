import { z } from 'zod';

const empty = z.strictObject({});

export const loginSchema = z.object({
  body: z.strictObject({ email: z.email(), password: z.string().min(1) }),
  query: empty,
  params: empty,
});

export const meSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: empty,
});
