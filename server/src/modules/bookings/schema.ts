import { z } from 'zod';

const empty = z.strictObject({});

export const bookingIdSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: z.strictObject({ id: z.uuid() }),
});

export const mineSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: empty,
});
