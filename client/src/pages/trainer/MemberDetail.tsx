import { useCallback, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import type { Exercise, TrainingPlan, WorkoutLog } from '../../types';
import { PlanBuilder } from './PlanBuilder';
import { TrainerLoadStatus } from './TrainerFeedback';
import { useTrainerData } from './trainerData';
import './trainer.css';

function PlanVersions({ plans }: { plans: TrainingPlan[] }) {
  if (plans.length === 0) return <p className="trainer-empty">No plans yet.</p>;

  return (
    <ol className="trainer-plan-versions">
      {plans.map((plan) => (
        <li key={plan.planId} className="trainer-plan-version">
          <div className="trainer-heading">
            <h3>Version {plan.version}</h3>
            {plan.isCurrent && <span className="trainer-current">Current</span>}
          </div>
          <p className="trainer-muted">Start date <time dateTime={plan.startDate}>{plan.startDate}</time></p>
          <div className="table-scroll" role="region" aria-label={`Version ${plan.version} exercises`} tabIndex={0}>
            <table>
              <thead><tr>
                <th scope="col">Exercise</th><th scope="col">Position</th><th scope="col">Sets</th><th scope="col">Reps</th>
              </tr></thead>
              <tbody>
                {plan.exercises.map((exercise) => (
                  <tr key={exercise.position}>
                    <th scope="row">{exercise.exerciseName}</th>
                    <td>{exercise.position}</td><td>{exercise.targetSets}</td><td>{exercise.targetReps}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </li>
      ))}
    </ol>
  );
}

function WorkoutLogs({ logs, exercises }: { logs: WorkoutLog[]; exercises: Exercise[] }) {
  const names = new Map(exercises.map((exercise) => [exercise.exerciseId, exercise.name]));

  return (
    <section className="trainer-panel" aria-labelledby="workout-logs-heading">
      <h2 id="workout-logs-heading">Workout logs</h2>
      {logs.length === 0 ? <p className="trainer-empty">No workouts logged yet.</p> : (
        <div className="table-scroll" role="region" aria-label="Workout logs" tabIndex={0}>
          <table>
            <thead><tr>
              <th scope="col">Exercise</th><th scope="col">Recorded at</th><th scope="col">Set</th>
              <th scope="col">Reps</th><th scope="col">Load</th>
            </tr></thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.logId}>
                  <th scope="row">{names.get(log.exerciseId) ?? log.exerciseId}</th>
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

function MemberOverview({ memberId }: { memberId: string }) {
  const load = useCallback(async () => {
    const [{ users }, { plans }, { exercises }, { logs }] = await Promise.all([
      api.users.trainerMembers(),
      api.plans.list(memberId),
      api.exercises.list(),
      api.logs.list(memberId),
    ]);
    const member = users.find(({ userId }) => userId === memberId.toLowerCase());
    if (!member) throw new ApiError('NOT_FOUND', 'Member not found');
    return { member, plans, exercises, logs };
  }, [memberId]);
  const { data, setData, error, retry } = useTrainerData(load);
  const [creating, setCreating] = useState(false);

  return (
    <div className="trainer-page">
      <Link className="trainer-back" to="/trainer/members">Back to my members</Link>
      <header>
        <h1>{data?.member.name ?? 'Member details'}</h1>
        {data && <p className="trainer-muted">{data.member.email}</p>}
      </header>
      {!data ? <TrainerLoadStatus error={error} retry={retry} /> : (
        <>
          {creating && <PlanBuilder
            memberId={memberId}
            exercises={data.exercises}
            onClose={() => setCreating(false)}
            onExerciseAdded={(exercise) => setData((current) => current && {
              ...current,
              exercises: [...current.exercises, exercise].sort((a, b) => a.name.localeCompare(b.name)),
            })}
            onCreated={(plan) => {
              setData((current) => current && {
                ...current,
                plans: [plan, ...current.plans.map((previous) => ({ ...previous, isCurrent: false }))],
              });
              setCreating(false);
            }}
          />}
          <section className="trainer-panel" aria-labelledby="plan-versions-heading">
            <div className="trainer-heading">
              <h2 id="plan-versions-heading">Plan versions</h2>
              {!creating && <button type="button" onClick={() => setCreating(true)}>New version</button>}
            </div>
            <PlanVersions plans={data.plans} />
          </section>
          <WorkoutLogs logs={data.logs} exercises={data.exercises} />
        </>
      )}
    </div>
  );
}

export function MemberDetail() {
  const { memberId } = useParams<'memberId'>();
  if (!memberId) return <Navigate to="/trainer/members" replace />;
  return <MemberOverview key={memberId} memberId={memberId} />;
}
