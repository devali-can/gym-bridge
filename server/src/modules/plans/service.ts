import type { PoolClient } from 'pg';
import { withTransaction } from '../../config/db';
import { notFound } from '../../errors';
import type { AuthContext, PlanExercise } from '../../types';
import {
  clearCurrentPlan, findPlans, insertPlan, insertPlanExercises, lockAssignedMember, lockReadableMember,
} from './repository';

export async function requireReadableMember(
  gymId: string, memberId: string, auth: AuthContext, client: PoolClient,
): Promise<void> {
  if (auth.role === 'MEMBER' && memberId.toLowerCase() !== auth.userId.toLowerCase()) {
    throw notFound();
  }
  const trainerId = auth.role === 'TRAINER' ? auth.userId : null;
  if (!await lockReadableMember(gymId, memberId, trainerId, client)) throw notFound();
}

export async function listPlans(gymId: string, memberId: string, auth: AuthContext) {
  return withTransaction(async (client) => {
    await requireReadableMember(gymId, memberId, auth, client);
    return { plans: await findPlans(gymId, memberId, client) };
  });
}

export async function createPlan(
  gymId: string,
  memberId: string,
  trainerId: string,
  input: { startDate: string; exercises: Omit<PlanExercise, 'exerciseName'>[] },
) {
  return withTransaction(async (client) => {
    if (!await lockAssignedMember(gymId, memberId, trainerId, client)) throw notFound();

    await clearCurrentPlan(gymId, memberId, client);
    const planId = await insertPlan(gymId, memberId, trainerId, input.startDate, client);
    const count = await insertPlanExercises(gymId, planId, input.exercises, client);
    if (count !== input.exercises.length) throw notFound();

    const [plan] = await findPlans(gymId, memberId, client, planId);
    return { plan };
  });
}
