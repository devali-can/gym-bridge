export function MemberError({ message }: { message: string | null }) {
  return message && <p className="form-error" role="alert">{message}</p>;
}

export function MemberLoadStatus({ error, refresh }: { error: string | null; refresh: () => void }) {
  if (!error) return <p className="member-muted" role="status">Loading…</p>;
  return (
    <>
      <MemberError message={error} />
      <button className="button-secondary member-retry" type="button" onClick={refresh}>Try again</button>
    </>
  );
}
