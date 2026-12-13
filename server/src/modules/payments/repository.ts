import { pool } from '../../config/db';
import type { Payment } from '../../types';

type PaymentRow = Omit<Payment, 'paidAt'> & { paidAt: Date };

const paymentColumns = `
  payment.payment_id AS "paymentId", payment.gym_id AS "gymId",
  payment.membership_id AS "membershipId", payment.amount::float8 AS amount,
  payment.paid_at AS "paidAt", payment.method
`;

function toPayment(row: PaymentRow): Payment {
  return { ...row, paidAt: row.paidAt.toISOString() };
}

export async function findPayments(gymId: string, membershipId: string): Promise<Payment[] | null> {
  // The left join preserves the membership row when it has no payments.
  const { rows } = await pool.query<PaymentRow | { paymentId: null }>(
    `SELECT ${paymentColumns}
     FROM membership LEFT JOIN payment ON payment.gym_id = membership.gym_id
       AND payment.membership_id = membership.membership_id
     WHERE membership.gym_id = $1 AND membership.membership_id = $2`,
    [gymId, membershipId],
  );
  if (rows.length === 0) return null;
  return rows.filter((row) => row.paymentId !== null).map(toPayment);
}

export async function insertPayment(
  gymId: string,
  membershipId: string,
  input: Pick<Payment, 'amount' | 'method'> & { paidAt: Date | null },
): Promise<Payment | null> {
  const { rows } = await pool.query<PaymentRow>(
    `INSERT INTO payment (gym_id, membership_id, amount, method, paid_at)
     SELECT gym_id, membership_id, $3, $4, COALESCE($5::timestamptz, now())
     FROM membership WHERE gym_id = $1 AND membership_id = $2 FOR KEY SHARE
     RETURNING ${paymentColumns}`,
    [gymId, membershipId, input.amount, input.method, input.paidAt],
  );
  return rows[0] ? toPayment(rows[0]) : null;
}
