import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import type { Exercise, TrainingPlan } from '../../types';
import { TrainerError } from './TrainerFeedback';
import { errorMessage } from './trainerData';

interface ExerciseRow {
  id: number;
  exerciseId: string;
  position: string;
  targetSets: string;
  targetReps: string;
}

function emptyRow(id: number, position: number): ExerciseRow {
  return { id, exerciseId: '', position: String(position), targetSets: '', targetReps: '' };
}

function AddExercise({ onAdded, onCancel }: { onAdded: (exercise: Exercise) => void; onCancel: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    setPending(true);
    setError(null);
    try {
      const { exercise } = await api.exercises.create(name);
      onAdded(exercise);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="trainer-catalog-form" onSubmit={submit} aria-busy={pending}>
      <label>Exercise name<input name="name" required /></label>
      <TrainerError message={error} />
      <div className="trainer-actions">
        <button type="submit" disabled={pending}>{pending ? 'Adding…' : 'Save exercise'}</button>
        <button type="button" className="button-secondary" onClick={onCancel} disabled={pending}>Cancel</button>
      </div>
    </form>
  );
}

export function PlanBuilder({
  memberId, exercises, onExerciseAdded, onCreated, onClose,
}: {
  memberId: string;
  exercises: Exercise[];
  onExerciseAdded: (exercise: Exercise) => void;
  onCreated: (plan: TrainingPlan) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const nextId = useRef(2);
  const [rows, setRows] = useState<ExerciseRow[]>([emptyRow(1, 1)]);
  const [addingExercise, setAddingExercise] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { panel.current?.focus(); }, []);

  function addRow() {
    const id = nextId.current++;
    setRows((current) => {
      const positions = new Set(current.map(({ position }) => Number(position)));
      let position = 1;
      while (positions.has(position)) position++;
      return [...current, emptyRow(id, position)];
    });
  }

  function updateRow(id: number, field: Exclude<keyof ExerciseRow, 'id'>, value: string) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
  }

  function addToCatalog(exercise: Exercise) {
    onExerciseAdded(exercise);
    setRows((current) => {
      const firstEmpty = current.find((row) => !row.exerciseId);
      return current.map((row) => row === firstEmpty ? { ...row, exerciseId: exercise.exerciseId } : row);
    });
    setAddingExercise(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const startDate = String(new FormData(event.currentTarget).get('startDate'));
    const items = rows.map((row) => ({
      exerciseId: row.exerciseId,
      position: Number(row.position),
      targetSets: Number(row.targetSets),
      targetReps: Number(row.targetReps),
    }));
    if (new Set(items.map(({ position }) => position)).size !== items.length) {
      setError('Use a unique position for each exercise.');
      return;
    }

    setPending(true);
    setError(null);
    try {
      const { plan } = await api.plans.create(memberId, { startDate, exercises: items });
      onCreated(plan);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="trainer-panel" ref={panel} tabIndex={-1} aria-labelledby="new-version-heading">
      <div className="trainer-heading">
        <h2 id="new-version-heading">New plan version</h2>
        {!addingExercise && (
          <button type="button" className="button-secondary" onClick={() => setAddingExercise(true)} disabled={pending}>
            Add exercise to catalog
          </button>
        )}
      </div>
      {addingExercise && <AddExercise onAdded={addToCatalog} onCancel={() => setAddingExercise(false)} />}
      <form className="trainer-plan-form" onSubmit={submit} aria-busy={pending}>
        <label className="trainer-start-date">Start date<input type="date" name="startDate" required /></label>
        {rows.map((row, index) => (
          <fieldset className="trainer-exercise-row" key={row.id}>
            <legend>Exercise {index + 1}</legend>
            <label className="trainer-exercise-picker">Exercise
              <select value={row.exerciseId} onChange={(event) => updateRow(row.id, 'exerciseId', event.target.value)} required>
                <option value="" disabled>Select an exercise</option>
                {exercises.map((exercise) => <option key={exercise.exerciseId} value={exercise.exerciseId}>{exercise.name}</option>)}
              </select>
            </label>
            <label>Position
              <input type="number" step="1" value={row.position} onChange={(event) => updateRow(row.id, 'position', event.target.value)} required />
            </label>
            <label>Sets
              <input type="number" min="1" step="1" value={row.targetSets} onChange={(event) => updateRow(row.id, 'targetSets', event.target.value)} required />
            </label>
            <label>Reps
              <input type="number" min="1" step="1" value={row.targetReps} onChange={(event) => updateRow(row.id, 'targetReps', event.target.value)} required />
            </label>
            {rows.length > 1 && (
              <button type="button" className="button-secondary" aria-label={`Remove exercise ${index + 1}`}
                onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))} disabled={pending}>Remove</button>
            )}
          </fieldset>
        ))}
        <TrainerError message={error} />
        <div className="trainer-actions">
          <button type="button" className="button-secondary" onClick={addRow} disabled={pending}>Add row</button>
          <button type="submit" disabled={pending || addingExercise || exercises.length === 0}>
            {pending ? 'Creating…' : 'Create version'}
          </button>
          <button type="button" className="button-secondary" onClick={onClose} disabled={pending || addingExercise}>Cancel</button>
        </div>
      </form>
    </section>
  );
}
