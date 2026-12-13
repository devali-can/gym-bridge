import { pool } from '../../config/db';
import type { Exercise } from '../../types';

export async function findExercises(gymId: string): Promise<Exercise[]> {
  const { rows } = await pool.query<Exercise>(
    `SELECT exercise_id AS "exerciseId", gym_id AS "gymId", name
     FROM exercise WHERE gym_id IS NULL OR gym_id = $1
     ORDER BY name, exercise_id`,
    [gymId],
  );
  return rows;
}

export async function insertExercise(gymId: string, name: string): Promise<Exercise> {
  const { rows } = await pool.query<Exercise>(
    `INSERT INTO exercise (gym_id, name) VALUES ($1, $2)
     RETURNING exercise_id AS "exerciseId", gym_id AS "gymId", name`,
    [gymId, name],
  );
  return rows[0];
}
