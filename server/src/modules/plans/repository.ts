import type { PoolClient } from 'pg';
import type { PlanExercise, TrainingPlan } from '../../types';

export async function lockReadableMember(
  gymId: string,
  memberId: string,
  trainerId: string | null,
  client: PoolClient,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM app_user
     WHERE gym_id = $1 AND user_id = $2 AND role = 'MEMBER'
       AND ($3::uuid IS NULL OR assigned_trainer_id = $3)
     FOR SHARE`,
    [gymId, memberId, trainerId],
  );
  return rowCount === 1;
}

export async function lockAssignedMember(
  gymId: string, memberId: string, trainerId: string, client: PoolClient,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM app_user
     WHERE gym_id = $1 AND user_id = $2 AND role = 'MEMBER' AND assigned_trainer_id = $3
     FOR NO KEY UPDATE`,
    [gymId, memberId, trainerId],
  );
  return rowCount === 1;
}

export async function findPlans(
  gymId: string, memberId: string, client: PoolClient, planId?: string,
): Promise<TrainingPlan[]> {
  const { rows } = await client.query<TrainingPlan>(
    `SELECT plan.plan_id AS "planId", plan.gym_id AS "gymId", plan.member_id AS "memberId",
       plan.trainer_id AS "trainerId", plan.version, to_char(plan.start_date, 'YYYY-MM-DD') AS "startDate",
       plan.is_current AS "isCurrent",
       COALESCE(jsonb_agg(jsonb_build_object(
         'exerciseId', exercise.exercise_id,
         'exerciseName', exercise.name,
         'position', item.position,
         'targetSets', item.target_sets,
         'targetReps', item.target_reps
       ) ORDER BY item.position) FILTER (WHERE exercise.exercise_id IS NOT NULL), '[]'::jsonb) AS exercises
     FROM training_plan AS plan
     LEFT JOIN plan_exercise AS item ON item.plan_id = plan.plan_id
     LEFT JOIN exercise ON exercise.exercise_id = item.exercise_id
       AND (exercise.gym_id IS NULL OR exercise.gym_id = plan.gym_id)
     WHERE plan.gym_id = $1 AND plan.member_id = $2 AND ($3::uuid IS NULL OR plan.plan_id = $3)
     GROUP BY plan.plan_id
     ORDER BY plan.version DESC`,
    [gymId, memberId, planId ?? null],
  );
  return rows;
}

export async function clearCurrentPlan(gymId: string, memberId: string, client: PoolClient): Promise<void> {
  await client.query(
    'UPDATE training_plan SET is_current = false WHERE gym_id = $1 AND member_id = $2 AND is_current',
    [gymId, memberId],
  );
}

export async function insertPlan(
  gymId: string, memberId: string, trainerId: string, startDate: string, client: PoolClient,
): Promise<string> {
  const { rows } = await client.query<{ planId: string }>(
    `INSERT INTO training_plan (gym_id, member_id, trainer_id, version, start_date, is_current)
     SELECT $1, $2, $3, COALESCE(max(version), 0) + 1, $4, true
     FROM training_plan WHERE gym_id = $1 AND member_id = $2
     RETURNING plan_id AS "planId"`,
    [gymId, memberId, trainerId, startDate],
  );
  return rows[0].planId;
}

export async function insertPlanExercises(
  gymId: string,
  planId: string,
  exercises: Omit<PlanExercise, 'exerciseName'>[],
  client: PoolClient,
): Promise<number | null> {
  const { rowCount } = await client.query(
    `INSERT INTO plan_exercise (plan_id, exercise_id, position, target_sets, target_reps)
     SELECT plan.plan_id, exercise.exercise_id, item.position, item."targetSets", item."targetReps"
     FROM training_plan AS plan
     CROSS JOIN jsonb_to_recordset($3::jsonb)
       AS item("exerciseId" uuid, position int, "targetSets" int, "targetReps" int)
     JOIN exercise ON exercise.exercise_id = item."exerciseId"
       AND (exercise.gym_id IS NULL OR exercise.gym_id = plan.gym_id)
     WHERE plan.gym_id = $1 AND plan.plan_id = $2`,
    [gymId, planId, JSON.stringify(exercises)],
  );
  return rowCount;
}
