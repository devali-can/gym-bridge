import { createHmac } from 'node:crypto';
import { compare } from 'bcryptjs';
import { JsonWebTokenError, sign, verify } from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../../config/env';
import { notFound, unauthenticated, validation } from '../../errors';
import type { AuthContext } from '../../types';
import { findLoginByEmail, findUserById } from './repository';
import { createUser } from '../users/service';
import { invitationEmail } from './schema';

const invitationAudience = 'gymbridge:member-invitation';
const invitationKey = createHmac('sha256', config.JWT_SECRET).update(invitationAudience).digest();
const invitationClaims = z.object({ gymId: z.uuid(), email: invitationEmail, exp: z.number().int() });

export function issueMemberInvitation(gymId: string, email: string) {
  return {
    invitation: sign({ gymId, email }, invitationKey, {
      algorithm: 'HS256',
      audience: invitationAudience,
      expiresIn: '24h',
    }),
  };
}

export async function registerMember(input: {
  name: string;
  email: string;
  password: string;
  invitation: string;
}) {
  const invalidInvitation = () => validation('Use a valid invitation for this email address.');
  let verified: unknown;
  try {
    verified = verify(input.invitation, invitationKey, {
      algorithms: ['HS256'],
      audience: invitationAudience,
    });
  } catch (error) {
    if (error instanceof JsonWebTokenError) throw invalidInvitation();
    throw error;
  }
  const claims = invitationClaims.safeParse(verified);
  if (!claims.success || claims.data.email !== input.email) throw invalidInvitation();
  const { name, email, password } = input;
  return createUser(claims.data.gymId, { name, email, password, role: 'MEMBER' });
}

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
