import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { createMembershipSchema, listMembershipsSchema, patchMembershipSchema } from './schema';
import { createMembership, listMemberships, patchMembership } from './service';

export const membershipsRoutes = Router();
const gymAdmin = requireRole('GYM_ADMIN');

membershipsRoutes.get('/memberships', authenticate, requireRole('GYM_ADMIN', 'MEMBER'), async (req, res) => {
  listMembershipsSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await listMemberships(gymIdOf(req), req.auth));
});

membershipsRoutes.post('/memberships', authenticate, gymAdmin, async (req, res) => {
  const { body } = createMembershipSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.status(201).json(await createMembership(gymIdOf(req), body));
});

membershipsRoutes.patch('/memberships/:id', authenticate, gymAdmin, async (req, res) => {
  const { body, params } = patchMembershipSchema.parse({
    body: req.body,
    query: req.query,
    params: req.params,
  });
  res.json(await patchMembership(gymIdOf(req), params.id, body));
});
