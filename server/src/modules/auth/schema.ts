import { z } from 'zod';

const empty = z.strictObject({});

export const loginSchema = z.object({
  body: z.strictObject({ email: z.email(), password: z.string().min(1) }),
  query: empty,
  params: empty,
});

export const invitationEmail = z.string().trim().pipe(z.email().max(254));

export const registerSchema = z.object({
  body: z.strictObject({
    name: z.string().trim().min(1).max(120),
    email: invitationEmail,
    password: z.string().min(8)
      .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password is too long'),
    invitation: z.string().trim().min(1).max(2048),
  }),
  query: empty,
  params: empty,
});

export const meSchema = z.object({
  body: empty.optional(),
  query: empty,
  params: empty,
});
