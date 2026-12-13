export function TrainerError({ message }: { message: string | null }) {
  return message && <p className="form-error" role="alert">{message}</p>;
}

export function TrainerLoadStatus({ error, retry }: { error: string | null; retry: () => void }) {
  if (!error) return <p className="trainer-empty" role="status">Loading…</p>;
  return (
    <>
      <TrainerError message={error} />
      <button type="button" className="button-secondary trainer-retry" onClick={retry}>Try again</button>
    </>
  );
}
