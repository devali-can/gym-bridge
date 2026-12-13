import { DatabaseError } from 'pg';
import { withTransaction } from '../../config/db';
import { conflict, notEligible, notFound } from '../../errors';
import type { AuthContext } from '../../types';
import {
  countConfirmed,
  findBooking,
  findMemberBookings,
  findRoster,
  findWaitlisted,
  hasActiveBooking,
  hasActiveMembership,
  insertBooking,
  lockClass,
  lockClassForBooking,
  updateBookingStatus,
} from './repository';

export async function bookClass(gymId: string, classId: string, memberId: string) {
  try {
    return await withTransaction(async (client) => {
      const groupClass = await lockClass(gymId, classId, client);
      if (!groupClass) throw notFound();
      if (groupClass.status === 'CLOSED') throw notEligible('CLASS_CLOSED');
      if (!await hasActiveMembership(gymId, classId, memberId, client)) {
        throw notEligible('NO_ACTIVE_MEMBERSHIP');
      }
      if (await hasActiveBooking(gymId, classId, memberId, client)) {
        throw notEligible('DUPLICATE_ACTIVE_BOOKING');
      }

      const confirmed = await countConfirmed(gymId, classId, client);
      const status = confirmed < groupClass.capacity ? 'CONFIRMED' : 'WAITLISTED';
      const booking = await insertBooking(gymId, classId, memberId, status, client);
      return { booking };
    });
  } catch (error) {
    if (error instanceof DatabaseError && error.code === '23505' && error.constraint === 'booking_one_active') {
      throw notEligible('DUPLICATE_ACTIVE_BOOKING');
    }
    throw error;
  }
}

export async function cancelBooking(gymId: string, bookingId: string, auth: AuthContext) {
  return withTransaction(async (client) => {
    const memberId = auth.role === 'GYM_ADMIN' ? null : auth.userId;
    const groupClass = await lockClassForBooking(gymId, bookingId, memberId, client);
    if (!groupClass) throw notFound();

    const current = await findBooking(gymId, bookingId, client);
    if (!current) throw notFound();
    if (current.status === 'CANCELLED') throw conflict('Booking is already cancelled');

    const booking = await updateBookingStatus(gymId, bookingId, 'CANCELLED', client);
    if (current.status === 'CONFIRMED' && groupClass.status === 'OPEN') {
      for (const entry of await findWaitlisted(gymId, groupClass.classId, client)) {
        if (await hasActiveMembership(gymId, groupClass.classId, entry.memberId, client)) {
          const promoted = await updateBookingStatus(gymId, entry.bookingId, 'CONFIRMED', client);
          return { booking, promoted };
        }
      }
    }
    return { booking, promoted: null };
  });
}

export async function listMemberBookings(gymId: string, memberId: string) {
  return withTransaction(async (client) => ({
    bookings: await findMemberBookings(gymId, memberId, client),
  }));
}

export async function listRoster(gymId: string, classId: string, auth: AuthContext) {
  return withTransaction(async (client) => {
    const trainerId = auth.role === 'GYM_ADMIN' ? null : auth.userId;
    const bookings = await findRoster(gymId, classId, trainerId, client);
    if (!bookings) throw notFound();
    return { bookings };
  });
}
