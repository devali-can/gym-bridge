import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { issueMemberInvitation } from '../auth/service';
import {
  assignTrainerSchema,
  createInvitationSchema,
  createUserSchema,
  listTrainerMembersSchema,
  listUsersSchema,
} from './schema';
import { assignTrainer, createUser, listTrainerMembers, listUsers } from './service';

export const usersRoutes = Router();
const gymAdmin = requireRole('GYM_ADMIN');

usersRoutes.get('/users', authenticate, gymAdmin, async (req, res) => {
  const { query } = listUsersSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.json(await listUsers(gymIdOf(req), query.role));
});

usersRoutes.post('/users', authenticate, gymAdmin, async (req, res) => {
  const { body } = createUserSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.status(201).json(await createUser(gymIdOf(req), body));
});

usersRoutes.post('/users/invitations', authenticate, gymAdmin, (req, res) => {
  const { body } = createInvitationSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.status(201).json(issueMemberInvitation(gymIdOf(req), body.email));
});

usersRoutes.patch('/users/:id/trainer', authenticate, gymAdmin, async (req, res) => {
  const { body, params } = assignTrainerSchema.parse({
    body: req.body,
    query: req.query,
    params: req.params,
  });
  res.json(await assignTrainer(gymIdOf(req), params.id, body.trainerId));
});

usersRoutes.get('/trainer/members', authenticate, requireRole('TRAINER'), async (req, res) => {
  listTrainerMembersSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await listTrainerMembers(gymIdOf(req), req.auth.userId));
});
