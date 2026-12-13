import type { PoolClient } from 'pg';
import { pool } from '../../config/db';
import type { GroupClass } from '../../types';

export type ClassRow = Omit<GroupClass, 'startTime'> & { startTime: Date };

export const classColumns = `
  group_class.class_id AS "classId", group_class.gym_id AS "gymId",
  group_class.trainer_id AS "trainerId", group_class.name,
  group_class.start_time AS "startTime", group_class.capacity, group_class.status
`;

export function toClass(row: ClassRow): GroupClass {
  return { ...row, startTime: row.startTime.toISOString() };
}

export async function insertClass(
  gymId: string,
  input: Pick<GroupClass, 'trainerId' | 'name' | 'capacity'> & { startTime: Date },
): Promise<GroupClass | null> {
  const { rows } = await pool.query<ClassRow>(
    `INSERT INTO group_class (gym_id, trainer_id, name, start_time, capacity)
     SELECT gym_id, user_id, $3, $4, $5
     FROM app_user WHERE gym_id = $1 AND user_id = $2 AND role = 'TRAINER'
     RETURNING ${classColumns}`,
    [gymId, input.trainerId, input.name, input.startTime, input.capacity],
  );
  return rows[0] ? toClass(rows[0]) : null;
}

export async function updateClass(
  gymId: string,
  classId: string,
  changes: Partial<Pick<GroupClass, 'name' | 'capacity' | 'status'> & { startTime: Date }>,
  client: PoolClient,
): Promise<GroupClass> {
  const { rows } = await client.query<ClassRow>(
    `UPDATE group_class
     SET name = COALESCE($3, name), start_time = COALESCE($4, start_time),
         capacity = COALESCE($5, capacity), status = COALESCE($6, status)
     WHERE gym_id = $1 AND class_id = $2
     RETURNING ${classColumns}`,
    [gymId, classId, changes.name, changes.startTime, changes.capacity, changes.status],
  );
  return toClass(rows[0]);
}
