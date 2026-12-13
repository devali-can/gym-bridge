import { Router } from 'express';
import { unauthenticated } from '../../errors';
import { authenticate } from '../../middleware/authenticate';
import { loginSchema, meSchema, registerSchema } from './schema';
import { login, me, registerMember } from './service';

export const authRoutes = Router();

authRoutes.post('/login', async (req, res) => {
  const { body } = loginSchema.parse({
    body: req.body,
    query: req.query,
    params: req.params,
  });
  res.json(await login(body.email, body.password));
});

authRoutes.post('/register', async (req, res) => {
  const { body } = registerSchema.parse({ body: req.body, query: req.query, params: req.params });
  res.status(201).json(await registerMember(body));
});

authRoutes.get('/me', authenticate, async (req, res) => {
  meSchema.parse({ body: req.body, query: req.query, params: req.params });
  if (!req.auth) throw unauthenticated();
  res.json(await me(req.auth));
});
