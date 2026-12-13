import { compare } from 'bcryptjs';
import { sign } from 'jsonwebtoken';
import { config } from '../../config/env';
import { notFound, unauthenticated } from '../../errors';
import type { AuthContext } from '../../types';
import { findLoginByEmail, findUserById } from './repository';

// A bcrypt cost-10 hash of a public placeholder keeps both failure paths comparable.
const dummyPasswordHash = '$2b$10$NXV7KTteUkAptEWCAOkAG.45AgDEbRfDng9NucFPcx.jnBCGWmPEm';

export async function login(email: string, password: string) {
  const credentials = await findLoginByEmail(email);
  const matches = await compare(password, credentials?.passwordHash ?? dummyPasswordHash);
  if (!credentials || !matches) throw unauthenticated('Invalid email or password');

  const { user } = credentials;
  const token = sign({ role: user.role, gymId: user.gymId }, config.JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.userId,
    expiresIn: '8h',
  });

  return { token, user };
}

export async function me(auth: AuthContext) {
  const user = await findUserById(auth.gymId, auth.userId);
  if (!user) throw notFound();
  return { user };
}
