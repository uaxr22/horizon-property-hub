import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from './config';
import { one, query } from './db';

export interface AuthUser { id: number; email: string; name: string; role: string }

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    (req as any).user = jwt.verify(token, config.jwtSecret) as AuthUser;
    next();
  } catch {
    res.status(401).json({ error: 'Not authenticated' });
  }
}

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body ?? {};
    const user = await one('SELECT * FROM users WHERE lower(email)=lower($1)', [email ?? '']);
    if (!user || !(await bcrypt.compare(password ?? '', user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const payload: AuthUser = { id: user.id, email: user.email, name: user.name, role: user.role };
    res.json({ token: jwt.sign(payload, config.jwtSecret, { expiresIn: '12h' }), user: payload });
  } catch (e) {
    next(e);
  }
});

authRouter.get('/me', requireAuth, (req, res) => res.json((req as any).user));

// Admins can add users
authRouter.post('/users', requireAuth, async (req, res, next) => {
  try {
    if ((req as any).user.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
    const { email, name, password, role } = req.body ?? {};
    if (!email || !password || !name) return res.status(400).json({ error: 'email, name and password are required' });
    const hash = await bcrypt.hash(password, 10);
    const [u] = await query('INSERT INTO users (email,name,password_hash,role) VALUES ($1,$2,$3,$4) RETURNING id,email,name,role', [email, name, hash, role || 'user']);
    res.status(201).json(u);
  } catch (e) {
    next(e);
  }
});
