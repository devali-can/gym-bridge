export function InlineError({ message }: { message: string | null }) {
  return message && <p className="form-error admin-error" role="alert">{message}</p>;
}

export function LoadFeedback({ error, retry }: { error: string | null; retry: () => void }) {
  if (!error) return <p className="admin-empty" role="status">Loading…</p>;
  return (
    <div className="admin-load-error">
      <InlineError message={error} />
      <button type="button" className="button-secondary" onClick={retry}>Try again</button>
    </div>
  );
}
