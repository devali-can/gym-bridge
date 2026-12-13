import { Router } from 'express';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { createExerciseSchema, listExercisesSchema } from './schema';
import { createExercise, listExercises } from './service';

export const exercisesRoutes = Router();

exercisesRoutes.get('/exercises', authenticate, requireRole('GYM_ADMIN', 'TRAINER', 'MEMBER'), async (req, res) => {
  listExercisesSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.json(await listExercises(gymIdOf(req)));
});

exercisesRoutes.post('/exercises', authenticate, requireRole('GYM_ADMIN', 'TRAINER'), async (req, res) => {
  const { body } = createExerciseSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.status(201).json(await createExercise(gymIdOf(req), body.name));
});
