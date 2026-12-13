import cors from 'cors';
import express from 'express';
import { config } from './config/env';
import { notFound } from './errors';
import { errorHandler } from './middleware/errorHandler';
import { authRoutes } from './modules/auth/routes';
import { bookingsRoutes } from './modules/bookings/routes';
import { classesRoutes } from './modules/classes/routes';
import { exercisesRoutes } from './modules/exercises/routes';
import { logsRoutes } from './modules/logs/routes';
import { membershipsRoutes } from './modules/memberships/routes';
import { paymentsRoutes } from './modules/payments/routes';
import { plansRoutes } from './modules/plans/routes';
import { usersRoutes } from './modules/users/routes';

export const app = express();

app.use(cors({ origin: config.CLIENT_ORIGIN }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/auth', authRoutes);
app.use(usersRoutes);
app.use(classesRoutes);
app.use(bookingsRoutes);
app.use(membershipsRoutes);
app.use(paymentsRoutes);
app.use(exercisesRoutes);
app.use(plansRoutes);
app.use(logsRoutes);
app.use((_req, _res) => {
  throw notFound();
});
app.use(errorHandler);
