import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate, gymIdOf } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { bookingIdSchema, mineSchema } from './schema';
import { bookClass, cancelBooking, listMemberBookings, listRoster } from './service';

export const bookingsRoutes = Router();
const member = requireRole('MEMBER');

bookingsRoutes.post('/classes/:id/book', authenticate, member, async (req, res) => {
  const { params } = bookingIdSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.status(201).json(await bookClass(gymIdOf(req), params.id, req.auth.userId));
});

bookingsRoutes.delete('/bookings/:id', authenticate, requireRole('MEMBER', 'GYM_ADMIN'), async (req, res) => {
  const { params } = bookingIdSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await cancelBooking(gymIdOf(req), params.id, req.auth));
});

bookingsRoutes.get('/bookings/mine', authenticate, member, async (req, res) => {
  mineSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await listMemberBookings(gymIdOf(req), req.auth.userId));
});

bookingsRoutes.get('/classes/:id/roster', authenticate, requireRole('GYM_ADMIN', 'TRAINER'), async (req, res) => {
  const { params } = bookingIdSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await listRoster(gymIdOf(req), params.id, req.auth));
});
