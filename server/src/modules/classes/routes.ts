import { Router } from 'express';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { createClassSchema, listClassesSchema, patchClassSchema } from './schema';
import { createClass, listClasses, patchClass } from './service';

export const classesRoutes = Router();
const gymAdmin = requireRole('GYM_ADMIN');

classesRoutes.get('/classes', authenticate, requireRole('GYM_ADMIN', 'TRAINER', 'MEMBER'), async (req, res) => {
  listClassesSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.json(await listClasses(gymIdOf(req)));
});

classesRoutes.post('/classes', authenticate, gymAdmin, async (req, res) => {
  const { body } = createClassSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.status(201).json(await createClass(gymIdOf(req), body));
});

classesRoutes.patch('/classes/:id', authenticate, gymAdmin, async (req, res) => {
  const { body, params } = patchClassSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.json(await patchClass(gymIdOf(req), params.id, body));
});
