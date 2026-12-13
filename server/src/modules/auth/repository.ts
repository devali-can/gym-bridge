import { pool } from '../../config/db';
import type { Role, User } from '../../types';

interface UserRow {
  user_id: string;
  gym_id: string | null;
  name: string;
  email: string;
  role: Role;
  assigned_trainer_id: string | null;
}

function toUser(row: UserRow): User {
  return {
    userId: row.user_id,
    gymId: row.gym_id,
    name: row.name,
    email: row.email,
    role: row.role,
    assignedTrainerId: row.assigned_trainer_id,
  };
}

// Public login resolves a global identity by its unique email before a tenant is known.
export async function findLoginByEmail(email: string) {
  const { rows } = await pool.query<UserRow & { password_hash: string }>(
    `SELECT user_id, gym_id, name, email, role, assigned_trainer_id, password_hash
     FROM app_user WHERE email = $1`,
    [email],
  );
  const row = rows[0];
  return row ? { user: toUser(row), passwordHash: row.password_hash } : null;
}

export async function findUserById(gymId: string | null, userId: string): Promise<User | null> {
  const { rows } = await pool.query<UserRow>(
    `SELECT user_id, gym_id, name, email, role, assigned_trainer_id
     FROM app_user WHERE gym_id IS NOT DISTINCT FROM $1::uuid AND user_id = $2`,
    [gymId, userId],
  );
  const row = rows[0];
  return row ? toUser(row) : null;
}
