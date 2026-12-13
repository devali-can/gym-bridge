import { useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import { InlineError } from './AdminFeedback';
import { useAdminAction } from './adminData';

export function MemberInvitation({ onClose }: { onClose: () => void }) {
  const { pending, error, run } = useAdminAction();
  const [invitation, setInvitation] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const link = invitation && new URL(`/register#invitation=${encodeURIComponent(invitation)}`, window.location.origin).href;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email')).trim();
    setInvitation('');
    setCopyStatus('');
    void run(async () => setInvitation((await api.users.inviteMember(email)).invitation));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus('Invitation link copied.');
    } catch {
      setCopyStatus('Select the invitation link and copy it manually.');
    }
  }

  return (
    <section className="admin-panel" aria-labelledby="invite-member-heading">
      <h2 id="invite-member-heading">Invite a member</h2>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="admin-fields">
          <label>Email<input name="email" type="email" autoComplete="off" maxLength={254} required /></label>
        </div>
        <InlineError message={error} />
        <div className="admin-actions">
          <button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create invitation'}</button>
          <button type="button" className="button-secondary" onClick={onClose} disabled={pending}>Close</button>
        </div>
      </form>
      {invitation && (
        <>
          <p>Share the link or code with the member. It expires in 24 hours.</p>
          <div className="admin-fields">
            <label>Invitation link<input value={link} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
            <label>Invitation code<input value={invitation} readOnly onFocus={(event) => event.currentTarget.select()} /></label>
          </div>
          <div className="admin-actions">
            <button type="button" className="button-secondary" onClick={() => void copyLink()}>Copy link</button>
            {copyStatus && <span role="status">{copyStatus}</span>}
          </div>
        </>
      )}
    </section>
  );
}
