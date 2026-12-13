import { useCallback, useState } from 'react';
import { api, ApiError } from '../../api/client';
import type { ClassWithCounts, EligibilityReason } from '../../types';
import { MemberError, MemberLoadStatus } from './MemberFeedback';
import { memberError, useMemberData } from './memberData';
import './member.css';

const eligibilityMessages: Record<EligibilityReason, string> = {
  NO_ACTIVE_MEMBERSHIP: 'You need an active membership that covers the class date.',
  CLASS_CLOSED: 'Bookings are closed for this class.',
  DUPLICATE_ACTIVE_BOOKING: 'You already have a booking for this class.',
};

function bookingError(error: unknown): string {
  if (error instanceof ApiError && error.code === 'NOT_ELIGIBLE') {
    const details = error.details;
    const reason = details && 'reason' in details ? details.reason : undefined;
    if (reason === 'NO_ACTIVE_MEMBERSHIP' || reason === 'CLASS_CLOSED' || reason === 'DUPLICATE_ACTIVE_BOOKING') {
      return eligibilityMessages[reason];
    }
    return 'You are not eligible to book this class.';
  }
  return memberError(error);
}

function BookingBoard({ showClasses }: { showClasses: boolean }) {
  const load = useCallback(async () => {
    const [{ classes }, { bookings }] = await Promise.all([
      showClasses ? api.classes.list() : Promise.resolve({ classes: [] }),
      api.bookings.mine(),
    ]);
    return { classes, bookings };
  }, [showClasses]);
  const { data, setData, error, loading, refresh } = useMemberData(load);
  const [pending, setPending] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ target: string; text: string; failed: boolean } | null>(null);

  async function perform(target: string, action: () => Promise<string | undefined>) {
    if (pending || loading) return;
    setPending(target);
    setFeedback(null);
    try {
      const text = await action();
      if (text) setFeedback({ target, text, failed: false });
    } catch (cause) {
      setFeedback({ target, text: bookingError(cause), failed: true });
    } finally {
      setPending(null);
    }
  }

  function book(groupClass: ClassWithCounts) {
    return perform(groupClass.classId, async () => {
      const { booking } = await api.bookings.create(groupClass.classId);
      setData((current) => current && {
        ...current,
        bookings: [{ ...booking, className: groupClass.name, startTime: groupClass.startTime }, ...current.bookings],
      });
      return booking.status;
    });
  }

  function cancel(bookingId: string) {
    return perform(bookingId, async () => {
      const { booking } = await api.bookings.cancel(bookingId);
      setData((current) => current && {
        ...current,
        bookings: current.bookings.map((item) => item.bookingId === bookingId ? { ...item, ...booking } : item),
      });
      return undefined;
    });
  }

  function refreshBookings() {
    setFeedback(null);
    refresh();
  }

  const busy = loading || pending !== null;

  return (
    <div className="member-page">
      <div className="member-heading">
        <h1>{showClasses ? 'Classes' : 'My bookings'}</h1>
        {!showClasses && data && (
          <button type="button" className="button-secondary" disabled={busy} onClick={refreshBookings}>
            {loading ? 'Refreshing…' : 'Refresh bookings'}
          </button>
        )}
      </div>
      {!data ? <MemberLoadStatus error={error} refresh={refreshBookings} /> : (
        <>
          <MemberError message={error} />
          {showClasses && (
            <section className="member-panel" aria-label="Gym classes">
              {data.classes.length === 0 ? <p className="member-muted">No classes are scheduled.</p> : (
                <ul className="member-list">
                  {data.classes.map((groupClass) => {
                    const result = feedback?.target === groupClass.classId ? feedback : null;
                    return (
                      <li key={groupClass.classId} className="member-list-item">
                        <div className="member-heading">
                          <div>
                            <h2>{groupClass.name}</h2>
                            <p className="member-muted">
                              <time dateTime={groupClass.startTime}>{new Date(groupClass.startTime).toLocaleString()}</time>
                            </p>
                          </div>
                          <div className="member-actions">
                            <span className="member-status" data-status={groupClass.status}>{groupClass.status === 'OPEN' ? 'Open' : 'Closed'}</span>
                            <button type="button" aria-label={`Book ${groupClass.name}`} disabled={busy} onClick={() => void book(groupClass)}>
                              {pending === groupClass.classId ? 'Booking…' : 'Book'}
                            </button>
                          </div>
                        </div>
                        <MemberError message={result?.failed ? result.text : null} />
                        {result && !result.failed && <p className="notice" role="status">{result.text}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          <section className="member-panel" aria-label="My bookings">
            {showClasses && (
              <div className="member-heading">
                <h2>My bookings</h2>
                <button type="button" className="button-secondary" disabled={busy} onClick={refreshBookings}>
                  {loading ? 'Refreshing…' : 'Refresh bookings'}
                </button>
              </div>
            )}
            {data.bookings.length === 0 ? <p className="member-muted">No bookings yet.</p> : (
              <ul className="member-list">
                {[...data.bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((booking) => (
                  <li className="member-list-item" key={booking.bookingId}>
                    <div className="member-heading">
                      <div>
                        <h3>{booking.className}</h3>
                        <p className="member-muted"><time dateTime={booking.startTime}>{new Date(booking.startTime).toLocaleString()}</time></p>
                      </div>
                      <div className="member-actions">
                        <span className="member-status" data-status={booking.status} role="status">{booking.status}</span>
                        {booking.status !== 'CANCELLED' && (
                          <button type="button" className="button-secondary" aria-label={`Cancel booking for ${booking.className}`}
                            onClick={() => void cancel(booking.bookingId)} disabled={busy}>
                            {pending === booking.bookingId ? 'Cancelling…' : 'Cancel'}
                          </button>
                        )}
                      </div>
                    </div>
                    <MemberError message={feedback?.target === booking.bookingId && feedback.failed ? feedback.text : null} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export function MemberClasses() {
  return <BookingBoard showClasses />;
}

export function MyBookings() {
  return <BookingBoard showClasses={false} />;
}
