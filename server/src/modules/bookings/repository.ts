import type { PoolClient } from 'pg';
import type { Booking, BookingStatus, ClassWithCounts, GroupClass } from '../../types';
import { classColumns, toClass, type ClassRow } from '../classes/repository';

type BookingRow = Omit<Booking, 'createdAt' | 'queuedAt'> & {
  createdAt: Date;
  queuedAt: Date | null;
};

const bookingColumns = `
  booking.booking_id AS "bookingId", booking.gym_id AS "gymId",
  booking.class_id AS "classId", booking.member_id AS "memberId", booking.status,
  booking.created_at AS "createdAt", booking.queued_at AS "queuedAt"
`;

function toBooking<T extends BookingRow>(row: T) {
  const { createdAt, queuedAt, ...fields } = row;
  return { ...fields, createdAt: createdAt.toISOString(), queuedAt: queuedAt?.toISOString() ?? null };
}

export async function lockClass(gymId: string, classId: string, client: PoolClient): Promise<GroupClass | null> {
  const { rows } = await client.query<ClassRow>(
    `SELECT ${classColumns}
     FROM group_class WHERE class_id = $1 AND gym_id = $2 FOR UPDATE`,
    [classId, gymId],
  );
  return rows[0] ? toClass(rows[0]) : null;
}

export async function lockClassForBooking(
  gymId: string, bookingId: string, memberId: string | null, client: PoolClient,
): Promise<GroupClass | null> {
  const { rows } = await client.query<ClassRow>(
    `SELECT ${classColumns}
     FROM group_class JOIN booking ON booking.gym_id = group_class.gym_id
       AND booking.class_id = group_class.class_id
     WHERE group_class.gym_id = $1 AND booking.booking_id = $2
       AND ($3::uuid IS NULL OR booking.member_id = $3)
     FOR UPDATE OF group_class`,
    [gymId, bookingId, memberId],
  );
  return rows[0] ? toClass(rows[0]) : null;
}

export async function hasActiveMembership(
  gymId: string, classId: string, memberId: string, client: PoolClient,
): Promise<boolean> {
  const { rows } = await client.query<{ eligible: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM membership JOIN group_class ON group_class.gym_id = membership.gym_id
       WHERE membership.gym_id = $1 AND group_class.class_id = $2 AND membership.member_id = $3
         AND membership.status = 'ACTIVE'
         AND group_class.start_time::date BETWEEN membership.start_date AND membership.end_date
     ) AS eligible`,
    [gymId, classId, memberId],
  );
  return rows[0].eligible;
}

export async function hasActiveBooking(
  gymId: string, classId: string, memberId: string, client: PoolClient,
): Promise<boolean> {
  const { rows } = await client.query<{ booked: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM booking WHERE gym_id = $1 AND class_id = $2 AND member_id = $3
         AND status <> 'CANCELLED'
     ) AS booked`,
    [gymId, classId, memberId],
  );
  return rows[0].booked;
}

export async function countConfirmed(gymId: string, classId: string, client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM booking
     WHERE gym_id = $1 AND class_id = $2 AND status = 'CONFIRMED'`,
    [gymId, classId],
  );
  return rows[0].count;
}

export async function insertBooking(
  gymId: string, classId: string, memberId: string, status: 'CONFIRMED' | 'WAITLISTED', client: PoolClient,
): Promise<Booking> {
  const { rows } = await client.query<BookingRow>(
    `INSERT INTO booking (gym_id, class_id, member_id, status, queued_at)
     VALUES ($1, $2, $3, $4, CASE WHEN $4::booking_status = 'WAITLISTED' THEN clock_timestamp() END)
     RETURNING ${bookingColumns}`,
    [gymId, classId, memberId, status],
  );
  return toBooking(rows[0]);
}

export async function findBooking(
  gymId: string, bookingId: string, client: PoolClient,
): Promise<Booking | null> {
  const { rows } = await client.query<BookingRow>(
    `SELECT ${bookingColumns} FROM booking WHERE gym_id = $1 AND booking_id = $2`,
    [gymId, bookingId],
  );
  return rows[0] ? toBooking(rows[0]) : null;
}

export async function updateBookingStatus(
  gymId: string, bookingId: string, status: BookingStatus, client: PoolClient,
): Promise<Booking> {
  const { rows } = await client.query<BookingRow>(
    `UPDATE booking SET status = $3 WHERE gym_id = $1 AND booking_id = $2
     RETURNING ${bookingColumns}`,
    [gymId, bookingId, status],
  );
  return toBooking(rows[0]);
}

export async function findWaitlisted(gymId: string, classId: string, client: PoolClient) {
  const { rows } = await client.query<Pick<Booking, 'bookingId' | 'memberId'>>(
    `SELECT booking_id AS "bookingId", member_id AS "memberId"
     FROM booking WHERE gym_id = $1 AND class_id = $2 AND status = 'WAITLISTED'
     ORDER BY queued_at, booking_id`,
    [gymId, classId],
  );
  return rows;
}

export async function findClassesWithCounts(
  gymId: string, client: PoolClient,
): Promise<ClassWithCounts[]> {
  const { rows } = await client.query<ClassRow & Pick<ClassWithCounts, 'confirmedCount' | 'waitlistCount'>>(
    `SELECT ${classColumns},
       (count(*) FILTER (WHERE booking.status = 'CONFIRMED'))::int AS "confirmedCount",
       (count(*) FILTER (WHERE booking.status = 'WAITLISTED'))::int AS "waitlistCount"
     FROM group_class LEFT JOIN booking ON booking.gym_id = group_class.gym_id
       AND booking.class_id = group_class.class_id AND booking.status <> 'CANCELLED'
     WHERE group_class.gym_id = $1
     GROUP BY group_class.class_id
     ORDER BY group_class.start_time, group_class.class_id`,
    [gymId],
  );
  return rows.map(({ confirmedCount, waitlistCount, ...row }) => ({
    ...toClass(row), confirmedCount, waitlistCount,
  }));
}

export async function findMemberBookings(gymId: string, memberId: string, client: PoolClient) {
  const { rows } = await client.query<BookingRow & { className: string; startTime: Date }>(
    `SELECT ${bookingColumns}, group_class.name AS "className", group_class.start_time AS "startTime"
     FROM booking JOIN group_class ON group_class.gym_id = booking.gym_id
       AND group_class.class_id = booking.class_id
     WHERE booking.gym_id = $1 AND booking.member_id = $2
     ORDER BY booking.created_at, booking.booking_id`,
    [gymId, memberId],
  );
  return rows.map(({ startTime, ...row }) => ({ ...toBooking(row), startTime: startTime.toISOString() }));
}

export async function findRoster(
  gymId: string, classId: string, trainerId: string | null, client: PoolClient,
) {
  const { rows } = await client.query<(BookingRow & { memberName: string }) | { bookingId: null }>(
    `SELECT ${bookingColumns}, member.name AS "memberName"
     FROM group_class LEFT JOIN (
       booking JOIN app_user AS member ON member.gym_id = booking.gym_id AND member.user_id = booking.member_id
     ) ON booking.gym_id = group_class.gym_id AND booking.class_id = group_class.class_id
       AND booking.status <> 'CANCELLED'
     WHERE group_class.gym_id = $1 AND group_class.class_id = $2
       AND ($3::uuid IS NULL OR group_class.trainer_id = $3)
     ORDER BY booking.status, booking.queued_at, booking.booking_id`,
    [gymId, classId, trainerId],
  );
  if (rows.length === 0) return null;
  return rows.filter((row) => row.bookingId !== null).map(toBooking);
}
