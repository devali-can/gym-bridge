import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { createLogSchema, listLogsSchema } from './schema';
import { createLog, listLogs } from './service';

export const logsRoutes = Router();

logsRoutes.post('/logs', authenticate, requireRole('MEMBER'), async (req, res) => {
  const { body } = createLogSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.status(201).json(await createLog(gymIdOf(req), req.auth.userId, body));
});

logsRoutes.get('/members/:memberId/logs', authenticate, requireRole('GYM_ADMIN', 'TRAINER', 'MEMBER'), async (req, res) => {
  const { params, query } = listLogsSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await listLogs(gymIdOf(req), params.memberId, req.auth, query));
});
