import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';

function messageFor(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Could not reach GymBridge. Please try again.';
}

export function useAdminData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    void load().then(
      (result) => { if (current) setData(result); },
      (cause: unknown) => { if (current) setError(messageFor(cause)); },
    );
    return () => { current = false; };
  }, [attempt, load]);

  function retry() {
    setError(null);
    setAttempt((revision) => revision + 1);
  }

  return { data, setData, error, retry };
}

export function useAdminAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setPending(false);
    }
  }

  return { pending, error, run };
}
