import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { createPlanSchema, listPlansSchema } from './schema';
import { createPlan, listPlans } from './service';

export const plansRoutes = Router();
const path = '/members/:memberId/plans';

plansRoutes.get(path, authenticate, requireRole('GYM_ADMIN', 'TRAINER', 'MEMBER'), async (req, res) => {
  const { params } = listPlansSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await listPlans(gymIdOf(req), params.memberId, req.auth));
});

plansRoutes.post(path, authenticate, requireRole('TRAINER'), async (req, res) => {
  const { body, params } = createPlanSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.status(201).json(await createPlan(gymIdOf(req), params.memberId, req.auth.userId, body));
});
