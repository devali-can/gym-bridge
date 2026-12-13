import { withTransaction } from '../../config/db';
import { notFound, validation } from '../../errors';
import type { AuthContext, Membership } from '../../types';
import { findMemberships, insertMembership, lockMembership, updateMembership } from './repository';

function validateDates(startDate: string, endDate: string): void {
  if (endDate < startDate) throw validation('End date must be on or after start date');
}

export async function listMemberships(gymId: string, auth: AuthContext) {
  const memberId = auth.role === 'GYM_ADMIN' ? null : auth.userId;
  return { memberships: await findMemberships(gymId, memberId) };
}

export async function createMembership(
  gymId: string,
  input: Pick<Membership, 'memberId' | 'package' | 'startDate' | 'endDate'>,
) {
  validateDates(input.startDate, input.endDate);
  const membership = await insertMembership(gymId, input);
  if (!membership) throw notFound();
  return { membership };
}

export async function patchMembership(
  gymId: string,
  membershipId: string,
  changes: Partial<Pick<Membership, 'package' | 'startDate' | 'endDate' | 'status'>>,
) {
  return withTransaction(async (client) => {
    const current = await lockMembership(gymId, membershipId, client);
    if (!current) throw notFound();

    const startDate = changes.startDate ?? current.startDate;
    const endDate = changes.endDate ?? current.endDate;
    validateDates(startDate, endDate);

    const membership = await updateMembership(gymId, membershipId, {
      package: changes.package ?? current.package,
      startDate,
      endDate,
      status: changes.status ?? current.status,
    }, client);
    return { membership };
  });
}
