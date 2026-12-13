import { z } from 'zod';

const empty = z.strictObject({});
const params = z.strictObject({ id: z.uuid() });

export const listPaymentsSchema = z.object({
  body: empty.optional(),
  query: empty,
  params,
});

export const createPaymentSchema = z.object({
  body: z.strictObject({
    amount: z.number().positive(),
    method: z.string().min(1),
    paidAt: z.iso.datetime({ offset: true }).optional(),
  }),
  query: empty,
  params,
});
