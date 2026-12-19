import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { requireAuth, signAuthToken } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';
import { env } from '../config/env.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
  timezone: z.string().min(1).max(64).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function setAuthCookie(res: import('express').Response, token: string): void {
  res.cookie('linkflow_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

authRouter.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration data', details: parsed.error.flatten() });
    return;
  }

  const { email, password, fullName, timezone } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();
  const db = await getDb();

  const existing = await db.get<{ id: string }>(
    'SELECT id FROM users WHERE email = ?',
    [normalizedEmail]
  );
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const id = uuidv4();
  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash(password, 12);

  await db.run(
    `INSERT INTO users (id, email, password_hash, full_name, timezone, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, normalizedEmail, passwordHash, fullName.trim(), timezone || 'UTC', now, now]
  );

  const token = signAuthToken({ id, email: normalizedEmail, fullName: fullName.trim() });
  setAuthCookie(res, token);

  await logAudit({
    userId: id,
    eventType: 'user.register',
    resourceType: 'user',
    resourceId: id,
    ipAddress: req.ip,
  });

  res.status(201).json({
    user: {
      id,
      email: normalizedEmail,
      fullName: fullName.trim(),
      timezone: timezone || 'UTC',
    },
    token,
  });
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email or password' });
    return;
  }

  const { email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase().trim();
  const db = await getDb();

  const user = await db.get<{
    id: string;
    email: string;
    password_hash: string;
    full_name: string;
    timezone: string;
  }>('SELECT id, email, password_hash, full_name, timezone FROM users WHERE email = ?', [
    normalizedEmail,
  ]);

  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const token = signAuthToken({
    id: user.id,
    email: user.email,
    fullName: user.full_name,
  });
  setAuthCookie(res, token);

  await logAudit({
    userId: user.id,
    eventType: 'user.login',
    resourceType: 'user',
    resourceId: user.id,
    ipAddress: req.ip,
  });

  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      timezone: user.timezone,
    },
    token,
  });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie('linkflow_token', { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const db = await getDb();
  const user = await db.get<{
    id: string;
    email: string;
    full_name: string;
    timezone: string;
    created_at: string;
  }>('SELECT id, email, full_name, timezone, created_at FROM users WHERE id = ?', [
    req.user!.id,
  ]);

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      timezone: user.timezone,
      createdAt: user.created_at,
    },
  });
});

authRouter.patch('/me', requireAuth, async (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    timezone: z.string().min(1).max(64).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update' });
    return;
  }

  const db = await getDb();
  const now = new Date().toISOString();
  const current = await db.get<{ full_name: string; timezone: string }>(
    'SELECT full_name, timezone FROM users WHERE id = ?',
    [req.user!.id]
  );
  if (!current) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const fullName = parsed.data.fullName?.trim() ?? current.full_name;
  const timezone = parsed.data.timezone ?? current.timezone;

  await db.run(
    'UPDATE users SET full_name = ?, timezone = ?, updated_at = ? WHERE id = ?',
    [fullName, timezone, now, req.user!.id]
  );

  res.json({
    user: {
      id: req.user!.id,
      email: req.user!.email,
      fullName,
      timezone,
    },
  });
});
