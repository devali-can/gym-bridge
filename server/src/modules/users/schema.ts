import { z } from 'zod';
import { invitationEmail } from '../auth/schema';

const empty = z.strictObject({});
const noBody = empty.optional();

export const createInvitationSchema = z.object({
  body: z.strictObject({ email: invitationEmail }),
  query: empty,
  params: empty,
});

export const listUsersSchema = z.object({
  body: noBody,
  query: z.strictObject({
    role: z.enum(['PLATFORM_ADMIN', 'GYM_ADMIN', 'TRAINER', 'MEMBER']).optional(),
  }),
  params: empty,
});

export const createUserSchema = z.object({
  body: z.strictObject({
    name: z.string().min(1),
    email: z.email(),
    password: z.string().min(1),
    role: z.enum(['TRAINER', 'MEMBER']),
  }),
  query: empty,
  params: empty,
});

export const assignTrainerSchema = z.object({
  body: z.strictObject({ trainerId: z.uuid().nullable() }),
  query: empty,
  params: z.strictObject({ id: z.uuid() }),
});

export const listTrainerMembersSchema = z.object({
  body: noBody,
  query: empty,
  params: empty,
});
