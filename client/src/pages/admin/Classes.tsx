import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import type { ClassWithCounts, GroupClass, User } from '../../types';
import { InlineError, LoadFeedback } from './AdminFeedback';
import { useAdminAction, useAdminData } from './adminData';
import './admin.css';

async function loadClasses() {
  const [{ classes }, { users }] = await Promise.all([api.classes.list(), api.users.list('TRAINER')]);
  return { classes, trainers: users };
}

function CreateClass({
  trainers, onCreated, onClose,
}: { trainers: User[]; onCreated: (groupClass: GroupClass) => void; onClose: () => void }) {
  const { pending, error, run } = useAdminAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const result = await api.classes.create({
        trainerId: String(fields.get('trainerId')),
        name: String(fields.get('name')).trim(),
        startTime: new Date(String(fields.get('startTime'))).toISOString(),
        capacity: Number(fields.get('capacity')),
      });
      onCreated(result.class);
    });
  }

  return (
    <section className="admin-panel" aria-labelledby="new-class-heading">
      <h2 id="new-class-heading">New class</h2>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="admin-fields">
          <label>Name<input name="name" required /></label>
          <label>Trainer
            <select name="trainerId" defaultValue="" required>
              <option value="" disabled>Select a trainer</option>
              {trainers.map((trainer) => (
                <option key={trainer.userId} value={trainer.userId}>{trainer.name} · {trainer.email}</option>
              ))}
            </select>
          </label>
          <label>Start time (local)<input name="startTime" type="datetime-local" required /></label>
          <label>Capacity<input name="capacity" type="number" min="1" step="1" required /></label>
        </div>
        <InlineError message={error} />
        <div className="admin-actions">
          <button type="submit" disabled={pending || trainers.length === 0}>{pending ? 'Creating…' : 'Create class'}</button>
          <button type="button" className="button-secondary" onClick={onClose} disabled={pending}>Cancel</button>
        </div>
        {trainers.length === 0 && <p className="admin-empty">Create a trainer before adding a class.</p>}
      </form>
    </section>
  );
}

function EditClass({ groupClass, onSaved }: { groupClass: ClassWithCounts; onSaved: (groupClass: GroupClass) => void }) {
  const { pending, error, run } = useAdminAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const result = await api.classes.update(groupClass.classId, {
        capacity: Number(fields.get('capacity')),
        status: fields.get('status') === 'CLOSED' ? 'CLOSED' : 'OPEN',
      });
      onSaved(result.class);
    });
  }

  return (
    <form onSubmit={submit} aria-busy={pending}>
      <div className="admin-fields">
        <label>Capacity<input name="capacity" type="number" min="1" step="1" defaultValue={groupClass.capacity} required /></label>
        <label>Status
          <select name="status" defaultValue={groupClass.status}>
            <option value="OPEN">Open</option><option value="CLOSED">Closed</option>
          </select>
        </label>
      </div>
      <InlineError message={error} />
      <div className="admin-actions">
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save class'}</button>
      </div>
    </form>
  );
}

function Roster({ classId }: { classId: string }) {
  const load = useCallback(async () => (await api.classes.roster(classId)).bookings, [classId]);
  const { data: bookings, error, retry } = useAdminData(load);
  if (!bookings) return <LoadFeedback error={error} retry={retry} />;
  if (bookings.length === 0) return <p className="admin-empty">No bookings for this class.</p>;

  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Class roster">
      <table>
        <thead><tr><th scope="col">Member</th><th scope="col">Status</th><th scope="col">Queued at</th></tr></thead>
        <tbody>
          {bookings.map((booking) => (
            <tr key={booking.bookingId}>
              <th scope="row">{booking.memberName}</th>
              <td>{booking.status === 'CONFIRMED' ? 'Confirmed' : 'Waitlisted'}</td>
              <td>{booking.queuedAt ? new Date(booking.queuedAt).toLocaleString() : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Classes() {
  const { data, setData, error, retry } = useAdminData(loadClasses);
  const [adding, setAdding] = useState(false);
  const [selection, setSelection] = useState<{ id: string; view: 'edit' | 'roster' } | null>(null);
  const details = useRef<HTMLElement>(null);
  const trainerNames = new Map(data?.trainers.map((trainer) => [trainer.userId, trainer.name]));
  const selected = data?.classes.find((groupClass) => groupClass.classId === selection?.id);

  useEffect(() => { if (selection) details.current?.focus(); }, [selection]);

  return (
    <section className="admin-page" aria-labelledby="classes-heading">
      <div className="admin-heading">
        <h1 id="classes-heading">Classes</h1>
        <button type="button" disabled={!data} onClick={() => setAdding(true)}>New class</button>
      </div>
      {adding && data && <CreateClass trainers={data.trainers} onClose={() => setAdding(false)} onCreated={(groupClass) => {
        setData((current) => current && {
          ...current,
          classes: [...current.classes, { ...groupClass, confirmedCount: 0, waitlistCount: 0 }]
            .sort((a, b) => a.startTime.localeCompare(b.startTime)),
        });
        setAdding(false);
      }} />}
      {!data ? <LoadFeedback error={error} retry={retry} /> : (
        <div className="admin-panel table-scroll" tabIndex={0} role="region" aria-label="Gym classes">
          {data.classes.length === 0 ? <p className="admin-empty">No classes yet.</p> : (
            <table>
              <thead><tr>
                <th scope="col">Class</th><th scope="col">Starts</th><th scope="col">Capacity</th>
                <th scope="col">Confirmed</th><th scope="col">Waitlist</th><th scope="col">Status</th><th scope="col">Actions</th>
              </tr></thead>
              <tbody>
                {data.classes.map((groupClass) => (
                  <tr key={groupClass.classId}>
                    <th scope="row">{groupClass.name}<small>{trainerNames.get(groupClass.trainerId) ?? 'Trainer'}</small></th>
                    <td><time dateTime={groupClass.startTime}>{new Date(groupClass.startTime).toLocaleString()}</time></td>
                    <td className="admin-number">{groupClass.capacity}</td>
                    <td className="admin-number">{groupClass.confirmedCount}</td>
                    <td className="admin-number">{groupClass.waitlistCount}</td>
                    <td>{groupClass.status === 'OPEN' ? 'Open' : 'Closed'}</td>
                    <td className="admin-actions-cell">
                      <div className="admin-actions">
                        <button type="button" className="button-secondary" aria-label={`Edit ${groupClass.name}`}
                          onClick={() => setSelection({ id: groupClass.classId, view: 'edit' })}>Edit</button>
                        <button type="button" className="button-secondary" aria-label={`Roster for ${groupClass.name}`}
                          onClick={() => setSelection({ id: groupClass.classId, view: 'roster' })}>Roster</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {selected && selection && (
        <section className="admin-panel" ref={details} tabIndex={-1} aria-labelledby="class-detail-heading">
          <div className="admin-panel-heading">
            <h2 id="class-detail-heading">{selection.view === 'edit' ? 'Edit class' : 'Roster'} · {selected.name}</h2>
            <button type="button" className="button-secondary" onClick={() => setSelection(null)}>Close</button>
          </div>
          {selection.view === 'edit' ? (
            <EditClass key={selected.classId} groupClass={selected} onSaved={(groupClass) => {
              setData((current) => current && {
                ...current,
                classes: current.classes.map((item) => item.classId === groupClass.classId ? { ...item, ...groupClass } : item),
              });
            }} />
          ) : <Roster key={selected.classId} classId={selected.classId} />}
        </section>
      )}
    </section>
  );
}
