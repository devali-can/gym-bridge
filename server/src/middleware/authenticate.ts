import type { Request, RequestHandler } from 'express';
import { JsonWebTokenError, verify } from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config/env';
import { forbidden, unauthenticated } from '../errors';
import type { AuthContext } from '../types';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const claimsSchema = z.object({
  sub: z.uuid(),
  role: z.enum(['PLATFORM_ADMIN', 'GYM_ADMIN', 'TRAINER', 'MEMBER']),
  gymId: z.uuid().nullable(),
  exp: z.number().int(),
}).refine(({ role, gymId }) => (role === 'PLATFORM_ADMIN') === (gymId === null));

export const authenticate: RequestHandler = (req, _res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
  if (!token) throw unauthenticated();

  let verified: unknown;
  try {
    verified = verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (error) {
    if (error instanceof JsonWebTokenError) throw unauthenticated();
    throw error;
  }

  const claims = claimsSchema.safeParse(verified);
  if (!claims.success) throw unauthenticated();

  const { sub, role, gymId } = claims.data;
  req.auth = { userId: sub, role, gymId };
  next();
};

export function gymIdOf(req: Request): string {
  const gymId = req.auth?.gymId;
  if (!gymId) throw forbidden();
  return gymId;
}
