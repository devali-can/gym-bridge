import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';

export function memberError(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Could not reach GymBridge. Please try again.';
}

export function useMemberData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void load().then(
      (result) => {
        if (active) {
          setData(result);
          setLoading(false);
        }
      },
      (cause: unknown) => {
        if (active) {
          setError(memberError(cause));
          setLoading(false);
        }
      },
    );
    return () => { active = false; };
  }, [attempt, load]);

  function refresh() {
    setError(null);
    setLoading(true);
    setAttempt((current) => current + 1);
  }

  return { data, setData, error, loading, refresh };
}
