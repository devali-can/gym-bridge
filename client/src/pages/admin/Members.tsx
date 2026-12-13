import { useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import type { User } from '../../types';
import { InlineError, LoadFeedback } from './AdminFeedback';
import { MemberInvitation } from './MemberInvitation';
import { useAdminAction, useAdminData } from './adminData';
import './admin.css';

const loadUsers = async () => (await api.users.list()).users;
const roleLabels = {
  PLATFORM_ADMIN: 'Platform admin',
  GYM_ADMIN: 'Gym admin',
  TRAINER: 'Trainer',
  MEMBER: 'Member',
};

function UserForm({ onCreated, onClose }: { onCreated: (user: User) => void; onClose: () => void }) {
  const { pending, error, run } = useAdminAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const { user } = await api.users.create({
        name: String(fields.get('name')).trim(),
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
        role: fields.get('role') === 'TRAINER' ? 'TRAINER' : 'MEMBER',
      });
      onCreated(user);
    });
  }

  return (
    <section className="admin-panel" aria-labelledby="add-user-heading">
      <h2 id="add-user-heading">Add user</h2>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="admin-fields">
          <label>Name<input name="name" autoComplete="name" required /></label>
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete="new-password" required /></label>
          <label>Role
            <select name="role">
              <option value="MEMBER">Member</option>
              <option value="TRAINER">Trainer</option>
            </select>
          </label>
        </div>
        <InlineError message={error} />
        <div className="admin-actions">
          <button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create user'}</button>
          <button type="button" className="button-secondary" onClick={onClose} disabled={pending}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function TrainerAssignment({
  user, trainers, onChanged,
}: { user: User; trainers: User[]; onChanged: (user: User) => void }) {
  const { pending, error, run } = useAdminAction();

  function assign(trainerId: string) {
    void run(async () => {
      const result = await api.users.assignTrainer(user.userId, trainerId || null);
      onChanged(result.user);
    });
  }

  return (
    <>
      <select
        aria-label={`Trainer for ${user.name} (${user.email})`}
        value={user.assignedTrainerId ?? ''}
        disabled={pending}
        onChange={(event) => assign(event.target.value)}
      >
        <option value="">Unassigned</option>
        {trainers.map((trainer) => (
          <option key={trainer.userId} value={trainer.userId}>{trainer.name} · {trainer.email}</option>
        ))}
      </select>
      <InlineError message={error} />
    </>
  );
}

export function Members() {
  const { data: users, setData, error, retry } = useAdminData(loadUsers);
  const [form, setForm] = useState<'add' | 'invite' | null>(null);
  const trainers = users?.filter(({ role }) => role === 'TRAINER') ?? [];

  return (
    <section className="admin-page" aria-labelledby="members-heading">
      <div className="admin-heading">
        <h1 id="members-heading">Members</h1>
        <div className="admin-actions">
          <button type="button" onClick={() => setForm('invite')}>Invite member</button>
          <button type="button" className="button-secondary" disabled={!users} onClick={() => setForm('add')}>Add user</button>
        </div>
      </div>
      {form === 'invite' && <MemberInvitation onClose={() => setForm(null)} />}
      {form === 'add' && (
        <UserForm onClose={() => setForm(null)} onCreated={(user) => {
          setData((current) => current ? [user, ...current] : [user]);
          setForm(null);
        }} />
      )}
      {!users ? <LoadFeedback error={error} retry={retry} /> : (
        <div className="admin-panel table-scroll" tabIndex={0} role="region" aria-label="Gym users">
          {users.length === 0 ? <p className="admin-empty">No users yet.</p> : (
            <table>
              <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Assigned trainer</th></tr></thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.userId}>
                    <th scope="row"><span>{user.name}</span><small>{user.email}</small></th>
                    <td>{roleLabels[user.role]}</td>
                    <td>{user.role === 'MEMBER' ? (
                      <TrainerAssignment user={user} trainers={trainers} onChanged={(updated) => {
                        setData((current) => current?.map((item) => item.userId === updated.userId ? updated : item) ?? null);
                      }} />
                    ) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
