import { DatabaseError } from 'pg';
import { notFound, validation } from '../../errors';
import type { Payment } from '../../types';
import { findPayments, insertPayment } from './repository';

export async function listPayments(gymId: string, membershipId: string) {
  const payments = await findPayments(gymId, membershipId);
  if (!payments) throw notFound();
  return { payments };
}

export async function createPayment(
  gymId: string,
  membershipId: string,
  input: Pick<Payment, 'amount' | 'method'> & { paidAt?: string },
) {
  const paidAt = input.paidAt === undefined ? null : new Date(input.paidAt);
  try {
    const payment = await insertPayment(gymId, membershipId, { ...input, paidAt });
    if (!payment) throw notFound();
    return { payment };
  } catch (error) {
    if (error instanceof DatabaseError && error.code === '22003') {
      throw validation('Payment amount is out of range');
    }
    throw error;
  }
}
