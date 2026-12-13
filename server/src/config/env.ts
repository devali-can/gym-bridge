import 'dotenv/config';
import { z } from 'zod';

const postgresUrl = z.url({ protocol: /^postgres(?:ql)?$/ });

const sharedEnv = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:5173'),
});

const envSchema = z.discriminatedUnion('NODE_ENV', [
  sharedEnv.extend({
    NODE_ENV: z.enum(['development', 'production']),
    DATABASE_URL: postgresUrl,
    JWT_SECRET: z.string().min(1),
  }),
  sharedEnv.extend({
    NODE_ENV: z.literal('test'),
    TEST_DATABASE_URL: postgresUrl,
    JWT_SECRET: z.string().min(1).default('test-secret'),
  }),
]);

export const config = envSchema.parse({
  ...process.env,
  NODE_ENV: process.env.NODE_ENV ?? 'development',
});
