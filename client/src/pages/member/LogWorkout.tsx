import { useCallback, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import type { Exercise, WorkoutLog } from '../../types';
import { MemberError, MemberLoadStatus } from './MemberFeedback';
import { memberError, useMemberData } from './memberData';
import './member.css';

function RecentWorkouts({ logs, exercises }: { logs: WorkoutLog[]; exercises: Exercise[] }) {
  const exerciseNames = new Map(exercises.map((exercise) => [exercise.exerciseId, exercise.name]));

  return (
    <section className="member-panel" aria-labelledby="recent-workouts-heading">
      <h2 id="recent-workouts-heading">Recent workouts</h2>
      {logs.length === 0 ? <p className="member-muted">No workouts logged yet.</p> : (
        <div className="table-scroll" role="region" aria-label="Recent workouts" tabIndex={0}>
          <table>
            <thead><tr>
              <th scope="col">Exercise</th><th scope="col">Recorded at</th><th scope="col">Set</th>
              <th scope="col">Reps</th><th scope="col">Load</th>
            </tr></thead>
            <tbody>
              {logs.slice(0, 10).map((log) => (
                <tr key={log.logId}>
                  <th scope="row">{exerciseNames.get(log.exerciseId) ?? log.exerciseId}</th>
                  <td><time dateTime={log.recordedAt}>{new Date(log.recordedAt).toLocaleString()}</time></td>
                  <td>{log.setNumber}</td><td>{log.repetitions}</td><td>{log.load}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function WorkoutPage({ memberId }: { memberId: string }) {
  const load = useCallback(async () => {
    const [{ exercises }, { logs }] = await Promise.all([api.exercises.list(), api.logs.list(memberId)]);
    return { exercises, logs };
  }, [memberId]);
  const { data, setData, error: loadError, refresh } = useMemberData(load);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    setError(null);
    setSaved(false);
    try {
      const { log } = await api.logs.create({
        exerciseId: String(fields.get('exerciseId')),
        setNumber: Number(fields.get('setNumber')),
        repetitions: Number(fields.get('repetitions')),
        load: Number(fields.get('load')),
      });
      setData((current) => current && { ...current, logs: [log, ...current.logs] });
      form.reset();
      setSaved(true);
    } catch (cause) {
      setError(memberError(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="member-page">
      <h1>Log workout</h1>
      {!data ? <MemberLoadStatus error={loadError} refresh={refresh} /> : (
        <>
          <section className="member-panel" aria-label="Log a workout">
            <form onSubmit={submit} aria-busy={pending}>
              <div className="member-fields">
                <label>Exercise
                  <select name="exerciseId" defaultValue="" required>
                    <option value="" disabled>Select an exercise</option>
                    {data.exercises.map((exercise) => (
                      <option key={exercise.exerciseId} value={exercise.exerciseId}>{exercise.name}</option>
                    ))}
                  </select>
                </label>
                <label>Set<input name="setNumber" type="number" min="1" step="1" required /></label>
                <label>Reps<input name="repetitions" type="number" min="1" step="1" required /></label>
                <label>Load<input name="load" type="number" min="0" step="0.01" required /></label>
              </div>
              <MemberError message={error} />
              {saved && <p className="notice" role="status">Workout logged.</p>}
              {data.exercises.length === 0 && <p className="member-muted">No exercises are available.</p>}
              <button type="submit" className="member-submit" disabled={pending || data.exercises.length === 0}>
                {pending ? 'Saving…' : 'Save workout'}
              </button>
            </form>
          </section>
          <RecentWorkouts logs={data.logs} exercises={data.exercises} />
        </>
      )}
    </div>
  );
}

export function LogWorkout() {
  const { user } = useAuth();
  return user && <WorkoutPage key={user.userId} memberId={user.userId} />;
}
