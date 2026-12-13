import type { ErrorRequestHandler } from 'express';
import { DatabaseError } from 'pg';
import { ZodError } from 'zod';
import { AppError, conflict, validation } from '../errors';

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) return validation();
  if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
    return validation('Malformed JSON body');
  }
  if (error instanceof DatabaseError) {
    if (error.code === '23505') return conflict();
    if (error.code === '23514' || error.code === '23503') return validation();

    // PostgreSQL diagnostics can contain row values, including credential hashes.
    console.error('Unhandled PostgreSQL error', {
      code: error.code,
      constraint: error.constraint,
      stack: error.stack?.split('\n').slice(1).join('\n'),
    });
  } else {
    console.error(error);
  }
  return new AppError('INTERNAL', 'Internal error');
}

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const { status, code, message, details } = toAppError(error);
  res.status(status).json({ error: { code, message, details } });
};
