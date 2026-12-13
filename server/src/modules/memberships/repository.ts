import type { PoolClient } from 'pg';
import { pool } from '../../config/db';
import type { Membership } from '../../types';

const membershipColumns = `
  membership_id AS "membershipId", gym_id AS "gymId", member_id AS "memberId",
  package, to_char(start_date, 'YYYY-MM-DD') AS "startDate",
  to_char(end_date, 'YYYY-MM-DD') AS "endDate", status
`;

export async function findMemberships(gymId: string, memberId: string | null): Promise<Membership[]> {
  const { rows } = await pool.query<Membership>(
    `SELECT ${membershipColumns}
     FROM membership WHERE gym_id = $1 AND ($2::uuid IS NULL OR member_id = $2)`,
    [gymId, memberId],
  );
  return rows;
}

export async function insertMembership(
  gymId: string,
  input: Pick<Membership, 'memberId' | 'package' | 'startDate' | 'endDate'>,
): Promise<Membership | null> {
  const { rows } = await pool.query<Membership>(
    `INSERT INTO membership (gym_id, member_id, package, start_date, end_date)
     SELECT gym_id, user_id, $3, $4::date, $5::date
     FROM app_user WHERE gym_id = $1 AND user_id = $2 AND role = 'MEMBER'
     RETURNING ${membershipColumns}`,
    [gymId, input.memberId, input.package, input.startDate, input.endDate],
  );
  return rows[0] ?? null;
}

export async function lockMembership(
  gymId: string,
  membershipId: string,
  client: PoolClient,
): Promise<Membership | null> {
  const { rows } = await client.query<Membership>(
    `SELECT ${membershipColumns}
     FROM membership WHERE gym_id = $1 AND membership_id = $2 FOR UPDATE`,
    [gymId, membershipId],
  );
  return rows[0] ?? null;
}

export async function updateMembership(
  gymId: string,
  membershipId: string,
  input: Pick<Membership, 'package' | 'startDate' | 'endDate' | 'status'>,
  client: PoolClient,
): Promise<Membership> {
  const { rows } = await client.query<Membership>(
    `UPDATE membership SET package = $3, start_date = $4, end_date = $5, status = $6
     WHERE gym_id = $1 AND membership_id = $2
     RETURNING ${membershipColumns}`,
    [gymId, membershipId, input.package, input.startDate, input.endDate, input.status],
  );
  return rows[0];
}
