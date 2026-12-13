import { hash } from 'bcryptjs';
import { notFound } from '../../errors';
import type { Role } from '../../types';
import { findAssignedMembers, findUsers, insertUser, updateAssignedTrainer } from './repository';

export async function listUsers(gymId: string, role?: Role) {
  return { users: await findUsers(gymId, role) };
}

export async function createUser(
  gymId: string,
  input: { name: string; email: string; password: string; role: 'TRAINER' | 'MEMBER' },
) {
  const { name, email, password, role } = input;
  const passwordHash = await hash(password, 10);
  const user = await insertUser(gymId, { name, email, passwordHash, role });
  return { user };
}

export async function assignTrainer(gymId: string, memberId: string, trainerId: string | null) {
  const user = await updateAssignedTrainer(gymId, memberId, trainerId);
  if (!user) throw notFound();
  return { user };
}

export async function listTrainerMembers(gymId: string, trainerId: string) {
  return { users: await findAssignedMembers(gymId, trainerId) };
}
