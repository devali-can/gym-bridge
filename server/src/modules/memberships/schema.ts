import { z } from 'zod';

const empty = z.strictObject({});
const date = z.iso.date().refine((value) => !value.startsWith('0000'));

export const listMembershipsSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: empty,
});

export const createMembershipSchema = z.object({
  body: z.strictObject({
    memberId: z.uuid(),
    package: z.string().min(1),
    startDate: date,
    endDate: date,
  }),
  query: empty,
  params: empty,
});

export const patchMembershipSchema = z.object({
  body: z.strictObject({
    package: z.string().min(1).optional(),
    startDate: date.optional(),
    endDate: date.optional(),
    status: z.enum(['ACTIVE', 'EXPIRED', 'SUSPENDED']).optional(),
  }),
  query: empty,
  params: z.strictObject({ id: z.uuid() }),
});
