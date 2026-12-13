import type { EligibilityReason, ErrorCode } from './types';

const statuses: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  NOT_ELIGIBLE: 409,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: object,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = statuses[code];
  }
}

export const validation = (message = 'Validation failed', details?: object) =>
  new AppError('VALIDATION', message, details);
export const unauthenticated = (message = 'Authentication required') =>
  new AppError('UNAUTHENTICATED', message);
export const forbidden = (message = 'Forbidden') => new AppError('FORBIDDEN', message);
export const notFound = (message = 'Not found') => new AppError('NOT_FOUND', message);
export const conflict = (message = 'Conflict') => new AppError('CONFLICT', message);
export const notEligible = (reason: EligibilityReason, message = 'Not eligible') =>
  new AppError('NOT_ELIGIBLE', message, { reason });
