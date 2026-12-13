import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Could not reach GymBridge. Please try again.';
}

export function useTrainerData<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void load().then(
      (result) => { if (active) setData(result); },
      (cause: unknown) => { if (active) setError(errorMessage(cause)); },
    );
    return () => { active = false; };
  }, [attempt, load]);

  function retry() {
    setError(null);
    setAttempt((current) => current + 1);
  }

  return { data, setData, error, retry };
}
