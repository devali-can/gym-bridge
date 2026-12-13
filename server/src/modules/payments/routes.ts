import { Router } from 'express';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { createPaymentSchema, listPaymentsSchema } from './schema';
import { createPayment, listPayments } from './service';

export const paymentsRoutes = Router();
const gymAdmin = requireRole('GYM_ADMIN');

paymentsRoutes.get('/memberships/:id/payments', authenticate, gymAdmin, async (req, res) => {
  const { params } = listPaymentsSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.json(await listPayments(gymIdOf(req), params.id));
});

paymentsRoutes.post('/memberships/:id/payments', authenticate, gymAdmin, async (req, res) => {
  const { body, params } = createPaymentSchema.parse({
    body: req.body,
    query: req.query,
    params: req.params,
  });
  res.status(201).json(await createPayment(gymIdOf(req), params.id, body));
});
