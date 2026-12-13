import { pool } from '../../config/db';
import type { Role, User } from '../../types';

const userColumns = `
  user_id AS "userId", gym_id AS "gymId", name, email, role,
  assigned_trainer_id AS "assignedTrainerId"
`;

export async function findUsers(gymId: string, role?: Role): Promise<User[]> {
  const { rows } = await pool.query<User>(
    `SELECT ${userColumns}
     FROM app_user
     WHERE gym_id = $1 AND ($2::user_role IS NULL OR role = $2)`,
    [gymId, role ?? null],
  );
  return rows;
}

export async function insertUser(
  gymId: string,
  input: Pick<User, 'name' | 'email' | 'role'> & { passwordHash: string },
): Promise<User> {
  const { rows } = await pool.query<User>(
    `INSERT INTO app_user (gym_id, name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${userColumns}`,
    [gymId, input.name, input.email, input.passwordHash, input.role],
  );
  return rows[0];
}

export async function updateAssignedTrainer(
  gymId: string,
  memberId: string,
  trainerId: string | null,
): Promise<User | null> {
  const { rows } = await pool.query<User>(
    `UPDATE app_user AS member
     SET assigned_trainer_id = $3
     WHERE member.gym_id = $1 AND member.user_id = $2 AND member.role = 'MEMBER'
       AND ($3::uuid IS NULL OR EXISTS (
         SELECT 1 FROM app_user AS trainer
         WHERE trainer.gym_id = $1 AND trainer.user_id = $3 AND trainer.role = 'TRAINER'
       ))
     RETURNING ${userColumns}`,
    [gymId, memberId, trainerId],
  );
  return rows[0] ?? null;
}

export async function findAssignedMembers(gymId: string, trainerId: string): Promise<User[]> {
  const { rows } = await pool.query<User>(
    `SELECT ${userColumns}
     FROM app_user
     WHERE gym_id = $1 AND assigned_trainer_id = $2 AND role = 'MEMBER'`,
    [gymId, trainerId],
  );
  return rows;
}
