import type { RequestHandler } from 'express';
import { forbidden, unauthenticated } from '../errors';
import type { Role } from '../types';

export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw unauthenticated();
    if (!roles.includes(req.auth.role)) throw forbidden();
    next();
  };
}
