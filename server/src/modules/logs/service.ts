import { DatabaseError } from 'pg';
import { withTransaction } from '../../config/db';
import { notFound, validation } from '../../errors';
import type { AuthContext, WorkoutLog } from '../../types';
import { requireReadableMember } from '../plans/service';
import { findLogs, insertLog } from './repository';

export async function createLog(
  gymId: string,
  memberId: string,
  input: Pick<WorkoutLog, 'exerciseId' | 'setNumber' | 'repetitions' | 'load'> & { recordedAt?: string },
) {
  const recordedAt = input.recordedAt === undefined ? null : new Date(input.recordedAt);
  try {
    const log = await insertLog(gymId, memberId, { ...input, recordedAt });
    if (!log) throw notFound();
    return { log };
  } catch (error) {
    if (error instanceof DatabaseError && error.code === '22003') {
      throw validation('Workout load is out of range');
    }
    throw error;
  }
}

export async function listLogs(
  gymId: string, memberId: string, auth: AuthContext, query: { from?: string; to?: string },
) {
  const from = query.from === undefined ? null : new Date(query.from);
  const to = query.to === undefined ? null : new Date(query.to);
  const inclusiveTo = query.to?.length !== 10;
  if (to && !inclusiveTo) to.setUTCDate(to.getUTCDate() + 1);
  if (from && to && (from > to || (!inclusiveTo && from.getTime() === to.getTime()))) {
    throw validation('From must be on or before to');
  }

  return withTransaction(async (client) => {
    await requireReadableMember(gymId, memberId, auth, client);
    return { logs: await findLogs(gymId, memberId, { from, to, inclusiveTo }, client) };
  });
}
