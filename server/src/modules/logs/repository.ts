import type { PoolClient } from 'pg';
import { pool } from '../../config/db';
import type { WorkoutLog } from '../../types';

type LogRow = Omit<WorkoutLog, 'recordedAt'> & { recordedAt: Date };

const logColumns = `
  log_id AS "logId", gym_id AS "gymId", member_id AS "memberId",
  exercise_id AS "exerciseId", recorded_at AS "recordedAt",
  set_number AS "setNumber", repetitions, load::float8 AS load
`;

function toLog(row: LogRow): WorkoutLog {
  return { ...row, recordedAt: row.recordedAt.toISOString() };
}

export async function insertLog(
  gymId: string,
  memberId: string,
  input: Pick<WorkoutLog, 'exerciseId' | 'setNumber' | 'repetitions' | 'load'> & { recordedAt: Date | null },
): Promise<WorkoutLog | null> {
  const { rows } = await pool.query<LogRow>(
    `INSERT INTO workout_log (gym_id, member_id, exercise_id, set_number, repetitions, load, recorded_at)
     SELECT member.gym_id, member.user_id, exercise.exercise_id, $4, $5, $6, COALESCE($7::timestamptz, now())
     FROM app_user AS member JOIN exercise ON exercise.gym_id IS NULL OR exercise.gym_id = member.gym_id
     WHERE member.gym_id = $1 AND member.user_id = $2 AND member.role = 'MEMBER'
       AND exercise.exercise_id = $3
     RETURNING ${logColumns}`,
    [gymId, memberId, input.exerciseId, input.setNumber, input.repetitions, input.load, input.recordedAt],
  );
  return rows[0] ? toLog(rows[0]) : null;
}

export async function findLogs(
  gymId: string,
  memberId: string,
  range: { from: Date | null; to: Date | null; inclusiveTo: boolean },
  client: PoolClient,
): Promise<WorkoutLog[]> {
  const { rows } = await client.query<LogRow>(
    `SELECT ${logColumns}
     FROM workout_log
     WHERE gym_id = $1 AND member_id = $2
       AND ($3::timestamptz IS NULL OR recorded_at >= $3)
       AND ($4::timestamptz IS NULL OR recorded_at < $4 OR ($5::boolean AND recorded_at = $4))
     ORDER BY recorded_at DESC, log_id DESC`,
    [gymId, memberId, range.from, range.to, range.inclusiveTo],
  );
  return rows.map(toLog);
}
