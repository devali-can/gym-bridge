import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import type { Membership, MembershipStatus, User } from '../../types';
import { InlineError, LoadFeedback } from './AdminFeedback';
import { useAdminAction, useAdminData } from './adminData';
import './admin.css';

const statuses: Record<MembershipStatus, string> = {
  ACTIVE: 'Active',
  EXPIRED: 'Expired',
  SUSPENDED: 'Suspended',
};

async function loadMemberships() {
  const [{ memberships }, { users }] = await Promise.all([api.memberships.list(), api.users.list('MEMBER')]);
  return { memberships, members: users };
}

function MembershipDates({ startDate, endDate }: Partial<Pick<Membership, 'startDate' | 'endDate'>>) {
  return (
    <>
      <label>Start date<input name="startDate" type="date" defaultValue={startDate} required /></label>
      <label>End date<input name="endDate" type="date" defaultValue={endDate} required /></label>
    </>
  );
}

function CreateMembership({
  members, onCreated, onClose,
}: { members: User[]; onCreated: (membership: Membership) => void; onClose: () => void }) {
  const { pending, error, run } = useAdminAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const { membership } = await api.memberships.create({
        memberId: String(fields.get('memberId')),
        package: String(fields.get('package')).trim(),
        startDate: String(fields.get('startDate')),
        endDate: String(fields.get('endDate')),
      });
      onCreated(membership);
    });
  }

  return (
    <section className="admin-panel" aria-labelledby="new-membership-heading">
      <h2 id="new-membership-heading">New membership</h2>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="admin-fields">
          <label>Member
            <select name="memberId" defaultValue="" required>
              <option value="" disabled>Select a member</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>{member.name} · {member.email}</option>
              ))}
            </select>
          </label>
          <label>Package<input name="package" required /></label>
          <MembershipDates />
        </div>
        <InlineError message={error} />
        <div className="admin-actions">
          <button type="submit" disabled={pending || members.length === 0}>
            {pending ? 'Creating…' : 'Create membership'}
          </button>
          <button type="button" className="button-secondary" onClick={onClose} disabled={pending}>Cancel</button>
        </div>
        {members.length === 0 && <p className="admin-empty">Create a member before adding a membership.</p>}
      </form>
    </section>
  );
}

function EditMembership({ membership, onSaved }: { membership: Membership; onSaved: (membership: Membership) => void }) {
  const { pending, error, run } = useAdminAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const status = fields.get('status');
    if (status !== 'ACTIVE' && status !== 'EXPIRED' && status !== 'SUSPENDED') return;
    void run(async () => {
      const result = await api.memberships.update(membership.membershipId, {
        startDate: String(fields.get('startDate')),
        endDate: String(fields.get('endDate')),
        status,
      });
      onSaved(result.membership);
    });
  }

  return (
    <div>
      <h3>Membership details</h3>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="admin-fields">
          <MembershipDates startDate={membership.startDate} endDate={membership.endDate} />
          <label>Status
            <select name="status" defaultValue={membership.status}>
              {Object.entries(statuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </label>
        </div>
        <InlineError message={error} />
        <div className="admin-actions">
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save membership'}</button>
        </div>
      </form>
    </div>
  );
}

const amountFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Payments({ membershipId }: { membershipId: string }) {
  const load = useCallback(async () => (await api.memberships.listPayments(membershipId)).payments, [membershipId]);
  const { data: payments, setData, error: loadError, retry } = useAdminData(load);
  const { pending, error, run } = useAdminAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const paidAt = String(fields.get('paidAt'));
    void run(async () => {
      const { payment } = await api.memberships.createPayment(membershipId, {
        amount: Number(fields.get('amount')),
        method: String(fields.get('method')).trim(),
        paidAt: paidAt ? new Date(paidAt).toISOString() : undefined,
      });
      setData((current) => current ? [payment, ...current] : [payment]);
      form.reset();
    });
  }

  return (
    <div className="admin-payments">
      <h3>Payments</h3>
      {!payments ? <LoadFeedback error={loadError} retry={retry} /> : (
        <>
          {payments.length === 0 ? <p className="admin-empty">No payments recorded.</p> : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Payments">
              <table>
                <thead><tr><th scope="col">Amount</th><th scope="col">Method</th><th scope="col">Paid at</th></tr></thead>
                <tbody>
                  {[...payments].sort((a, b) => b.paidAt.localeCompare(a.paidAt)).map((payment) => (
                    <tr key={payment.paymentId}>
                      <td className="admin-number">{amountFormat.format(payment.amount)}</td>
                      <td>{payment.method}</td>
                      <td>{new Date(payment.paidAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <form onSubmit={submit} aria-busy={pending}>
            <div className="admin-fields">
              <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required /></label>
              <label>Method<input name="method" required /></label>
              <label>Paid at (optional)<input name="paidAt" type="datetime-local" /></label>
            </div>
            <InlineError message={error} />
            <div className="admin-actions">
              <button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Add payment'}</button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}

export function Memberships() {
  const { data, setData, error, retry } = useAdminData(loadMemberships);
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const details = useRef<HTMLElement>(null);
  const memberNames = new Map(data?.members.map((member) => [member.userId, member.name]));
  const selected = data?.memberships.find((membership) => membership.membershipId === selectedId);

  useEffect(() => { if (selectedId) details.current?.focus(); }, [selectedId]);

  return (
    <section className="admin-page" aria-labelledby="memberships-heading">
      <div className="admin-heading">
        <h1 id="memberships-heading">Memberships</h1>
        <button type="button" disabled={!data} onClick={() => setAdding(true)}>New membership</button>
      </div>
      {adding && data && (
        <CreateMembership members={data.members} onClose={() => setAdding(false)} onCreated={(membership) => {
          setData((current) => current && { ...current, memberships: [membership, ...current.memberships] });
          setAdding(false);
        }} />
      )}
      {!data ? <LoadFeedback error={error} retry={retry} /> : (
        <div className="admin-panel table-scroll" tabIndex={0} role="region" aria-label="Gym memberships">
          {data.memberships.length === 0 ? <p className="admin-empty">No memberships yet.</p> : (
            <table>
              <thead><tr>
                <th scope="col">Member</th><th scope="col">Package</th><th scope="col">Start date</th>
                <th scope="col">End date</th><th scope="col">Status</th><th scope="col">Actions</th>
              </tr></thead>
              <tbody>
                {data.memberships.map((membership) => {
                  const name = memberNames.get(membership.memberId) ?? 'Member';
                  return (
                    <tr key={membership.membershipId}>
                      <th scope="row">{name}</th>
                      <td>{membership.package}</td><td>{membership.startDate}</td><td>{membership.endDate}</td>
                      <td>{statuses[membership.status]}</td>
                      <td>
                        <button type="button" className="button-secondary" aria-label={`Manage ${membership.package} for ${name}`}
                          aria-expanded={selectedId === membership.membershipId}
                          onClick={() => setSelectedId(membership.membershipId)}>Manage</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
      {selected && (
        <section className="admin-panel" ref={details} tabIndex={-1} aria-labelledby="membership-detail-heading">
          <div className="admin-panel-heading">
            <h2 id="membership-detail-heading">{memberNames.get(selected.memberId) ?? 'Member'} · {selected.package}</h2>
            <button type="button" className="button-secondary" onClick={() => setSelectedId(null)}>Close</button>
          </div>
          <div className="admin-detail" key={selected.membershipId}>
            <EditMembership membership={selected} onSaved={(membership) => {
              setData((current) => current && {
                ...current,
                memberships: current.memberships.map((item) => item.membershipId === membership.membershipId ? membership : item),
              });
            }} />
            <Payments membershipId={selected.membershipId} />
          </div>
        </section>
      )}
    </section>
  );
}
