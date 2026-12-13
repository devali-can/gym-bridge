import { findExercises, insertExercise } from './repository';

export async function listExercises(gymId: string) {
  return { exercises: await findExercises(gymId) };
}

export async function createExercise(gymId: string, name: string) {
  return { exercise: await insertExercise(gymId, name) };
}
