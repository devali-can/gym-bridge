import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate } from '../../middleware/authenticate';
import { loginSchema, meSchema } from './schema';
import { login, me } from './service';

export const authRoutes = Router();

authRoutes.post('/login', async (req, res) => {
  const { body } = loginSchema.parse({
    body: req.body,
    query: req.query,
    params: req.params,
  });
  res.json(await login(body.email, body.password));
});

authRoutes.get('/me', authenticate, async (req, res) => {
  meSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await me(req.auth));
});
