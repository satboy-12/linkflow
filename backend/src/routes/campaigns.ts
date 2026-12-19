import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { createRequire } from 'node:module';
import { env } from '../config/env.js';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { enqueueScheduledPost, cancelScheduledJobsForPost } from '../services/scheduler.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse') as (buf: Buffer) => Promise<{ text: string; numpages: number }>;

export const campaignsRouter = Router();
campaignsRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function parsePdfDays(rawText: string) {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const dayRegex = /(?:^|\n)\s*(?:##\s*)?Day\s*0?(\d{1,2})\b[^\n]*/gi;
  const matches = [...normalized.matchAll(dayRegex)];

  const packages: Array<{
    dayNumber: number;
    title: string;
    caption: string;
    hashtags: string[];
    cta: string;
    slides: Array<{ slideNumber: number; title: string; body: string }>;
  }> = [];

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const dayNumber = Number(m[1]);
    if (dayNumber < 1 || dayNumber > 30) continue;

    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
    const block = normalized.slice(start, end).trim();

    const headerTitle = m[0].replace(/^\s*(?:##\s*)?Day\s*0?\d{1,2}\s*[-:|–—]?\s*/i, '').trim();
    const hashtags = Array.from(new Set((block.match(/#[A-Za-z0-9_]+/g) || [])));

    // Split slides if "Slide X" markers exist, otherwise treat paragraphs as slides
    const slideMatches = [...block.matchAll(/(?:^|\n)\s*Slide\s*(\d+)\s*[:\-]?\s*([^\n]*)/gi)];
    const slides: Array<{ slideNumber: number; title: string; body: string }> = [];

    if (slideMatches.length > 0) {
      for (let s = 0; s < slideMatches.length; s++) {
        const sm = slideMatches[s];
        const sStart = (sm.index ?? 0) + sm[0].length;
        const sEnd = s + 1 < slideMatches.length ? (slideMatches[s + 1].index ?? block.length) : block.length;
        slides.push({
          slideNumber: Number(sm[1]) || s + 1,
          title: (sm[2] || `Slide ${s + 1}`).trim(),
          body: block.slice(sStart, sEnd).trim() || sm[2] || '',
        });
      }
    } else {
      const paras = block.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      const slideParas = paras.length > 0 ? paras.slice(0, 8) : [block || `Day ${dayNumber} Carousel`];
      slideParas.forEach((p, idx) => {
        slides.push({
          slideNumber: idx + 1,
          title: idx === 0 ? (headerTitle || `Day ${dayNumber}`) : `Slide ${idx + 1}`,
          body: p,
        });
      });
    }

    const caption = block
      .replace(/#[A-Za-z0-9_]+/g, '')
      .trim()
      .slice(0, 2500);

    packages.push({
      dayNumber,
      title: headerTitle || `Day ${dayNumber} Carousel`,
      caption: caption || `Day ${dayNumber} LinkedIn Carousel`,
      hashtags,
      cta: '',
      slides,
    });
  }

  return packages;
}

function parseScheduleTxt(rawTxt: string, defaultTz = 'Asia/Kolkata') {
  const lines = rawTxt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let timezone = defaultTz;

  for (const line of lines) {
    if (/^Timezone\s*:/i.test(line)) {
      timezone = line.split(':')[1]?.trim() || defaultTz;
    }
  }

  const entries: Array<{
    dayNumber: number;
    publishDate: string;
    publishTime: string;
    timezone: string;
    scheduledAt: string;
    isValid: boolean;
    validationError: string | null;
  }> = [];

  const seenDays = new Set<number>();

  for (const line of lines) {
    const m = line.match(/^Day\s*0?(\d{1,2})\s*\|\s*(\d{4}-\d{2}-\d{2})\s*\|\s*([0-9:]{4,5}(?:\s*[AP]M)?)/i);
    if (!m) continue;

    const dayNumber = Number(m[1]);
    const publishDate = m[2];
    const publishTime = m[3].toUpperCase();

    let isValid = true;
    let validationError: string | null = null;

    if (dayNumber < 1 || dayNumber > 30) {
      isValid = false;
      validationError = 'Day number must be between 1 and 30';
    } else if (seenDays.has(dayNumber)) {
      isValid = false;
      validationError = `Duplicate entry for Day ${dayNumber}`;
    }
    seenDays.add(dayNumber);

    const parsed = new Date(`${publishDate} ${publishTime}`);
    const scheduledAt = Number.isNaN(parsed.getTime())
      ? new Date().toISOString()
      : parsed.toISOString();

    if (Number.isNaN(parsed.getTime())) {
      isValid = false;
      validationError = 'Invalid date or time format';
    }

    entries.push({
      dayNumber,
      publishDate,
      publishTime,
      timezone,
      scheduledAt,
      isValid,
      validationError,
    });
  }

  return { timezone, entries };
}

campaignsRouter.get('/', async (req, res) => {
  const db = await getDb();
  const campaigns = await db.query(
    'SELECT * FROM content_campaigns WHERE user_id = ? ORDER BY created_at DESC',
    [req.user!.id]
  );
  res.json({ campaigns });
});

campaignsRouter.post('/', async (req, res) => {
  const { name, linkedinAccountId, destinationType, destinationUrn, destinationName, timezone } =
    req.body as Record<string, string | undefined>;

  const db = await getDb();
  const id = uuidv4();
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO content_campaigns
     (id, user_id, name, linkedin_account_id, destination_type, destination_urn, destination_name, timezone, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`,
    [
      id,
      req.user!.id,
      (name || '30-Day LinkedIn Carousel Campaign').trim(),
      linkedinAccountId ?? null,
      destinationType || 'person',
      destinationUrn ?? null,
      destinationName ?? null,
      timezone || 'Asia/Kolkata',
      now,
      now,
    ]
  );

  const campaign = await db.get('SELECT * FROM content_campaigns WHERE id = ?', [id]);
  res.status(201).json({ campaign });
});

campaignsRouter.get('/:id', async (req, res) => {
  const db = await getDb();
  const campaign = await db.get(
    'SELECT * FROM content_campaigns WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const [days, packages, schedules, logs] = await Promise.all([
    db.query('SELECT * FROM campaign_days WHERE campaign_id = ? ORDER BY day_number ASC', [req.params.id]),
    db.query('SELECT * FROM carousel_packages WHERE campaign_id = ? ORDER BY day_number ASC', [req.params.id]),
    db.query('SELECT * FROM campaign_schedules WHERE campaign_id = ? ORDER BY day_number ASC', [req.params.id]),
    db.query('SELECT * FROM campaign_execution_logs WHERE campaign_id = ? ORDER BY created_at DESC LIMIT 30', [req.params.id]),
  ]);

  res.json({ campaign, days, packages, schedules, logs });
});

campaignsRouter.post('/:id/upload-pdf', upload.single('pdf'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'PDF file is required' });
    return;
  }

  const db = await getDb();
  const campaign = await db.get<{ id: string }>(
    'SELECT id FROM content_campaigns WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const parsed = await pdfParse(req.file.buffer);
  const packages = parsePdfDays(parsed.text);
  const now = new Date().toISOString();

  fs.mkdirSync(env.uploadDir, { recursive: true });
  const storagePath = path.join(env.uploadDir, `${uuidv4()}.pdf`);
  fs.writeFileSync(storagePath, req.file.buffer);

  await db.run(
    `INSERT INTO campaign_uploads (id, campaign_id, user_id, upload_type, original_name, file_size, storage_path, parsed_summary, created_at)
     VALUES (?, ?, ?, 'pdf', ?, ?, ?, ?, ?)`,
    [
      uuidv4(),
      campaign.id,
      req.user!.id,
      req.file.originalname,
      req.file.size,
      storagePath,
      JSON.stringify({ pages: parsed.numpages, packagesDetected: packages.length }),
      now,
    ]
  );

  await db.run('DELETE FROM carousel_packages WHERE campaign_id = ?', [campaign.id]);

  for (const pkg of packages) {
    let day = await db.get<{ id: string }>(
      'SELECT id FROM campaign_days WHERE campaign_id = ? AND day_number = ?',
      [campaign.id, pkg.dayNumber]
    );
    const dayId = day?.id || uuidv4();
    if (!day) {
      await db.run(
        `INSERT INTO campaign_days (id, campaign_id, user_id, day_number, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
        [dayId, campaign.id, req.user!.id, pkg.dayNumber, now, now]
      );
    }

    const pkgId = uuidv4();
    await db.run(
      `INSERT INTO carousel_packages (id, campaign_id, campaign_day_id, user_id, day_number, title, caption, hashtags, cta, slide_count, validation_status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'valid', ?, ?)`,
      [
        pkgId,
        campaign.id,
        dayId,
        req.user!.id,
        pkg.dayNumber,
        pkg.title,
        pkg.caption,
        JSON.stringify(pkg.hashtags),
        pkg.cta,
        pkg.slides.length,
        now,
        now,
      ]
    );

    for (const slide of pkg.slides) {
      await db.run(
        `INSERT INTO carousel_slides (id, package_id, slide_number, title, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [uuidv4(), pkgId, slide.slideNumber, slide.title, slide.body, now]
      );
    }
  }

  await db.run(
    'UPDATE content_campaigns SET pdf_filename = ?, updated_at = ? WHERE id = ?',
    [req.file.originalname, now, campaign.id]
  );

  res.json({
    ok: true,
    pages: parsed.numpages,
    packagesDetected: packages.length,
    packages,
  });
});

campaignsRouter.post('/:id/upload-txt', upload.single('txt'), async (req, res) => {
  const rawText = req.file ? req.file.buffer.toString('utf8') : (req.body.txtContent as string | undefined);
  if (!rawText || !rawText.trim()) {
    res.status(400).json({ error: 'Schedule TXT file or text is required' });
    return;
  }

  const db = await getDb();
  const campaign = await db.get<{ id: string; timezone: string }>(
    'SELECT id, timezone FROM content_campaigns WHERE id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const { timezone, entries } = parseScheduleTxt(rawText, campaign.timezone);
  const now = new Date().toISOString();

  await db.run('DELETE FROM campaign_schedules WHERE campaign_id = ?', [campaign.id]);

  for (const entry of entries) {
    let day = await db.get<{ id: string }>(
      'SELECT id FROM campaign_days WHERE campaign_id = ? AND day_number = ?',
      [campaign.id, entry.dayNumber]
    );
    const dayId = day?.id || uuidv4();
    if (!day) {
      await db.run(
        `INSERT INTO campaign_days (id, campaign_id, user_id, day_number, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
        [dayId, campaign.id, req.user!.id, entry.dayNumber, now, now]
      );
    }

    await db.run(
      `INSERT INTO campaign_schedules (id, campaign_id, campaign_day_id, user_id, day_number, publish_date, publish_time, timezone, scheduled_at, is_valid, validation_error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        campaign.id,
        dayId,
        req.user!.id,
        entry.dayNumber,
        entry.publishDate,
        entry.publishTime,
        entry.timezone,
        entry.scheduledAt,
        entry.isValid ? 1 : 0,
        entry.validationError,
        now,
      ]
    );
  }

  await db.run(
    'UPDATE content_campaigns SET txt_filename = ?, timezone = ?, updated_at = ? WHERE id = ?',
    [req.file?.originalname || 'schedule.txt', timezone, now, campaign.id]
  );

  const validCount = entries.filter((e) => e.isValid).length;
  const invalidCount = entries.length - validCount;

  res.json({
    ok: true,
    timezone,
    totalSchedules: entries.length,
    validSchedules: validCount,
    invalidSchedules: invalidCount,
    entries,
  });
});

campaignsRouter.post('/:id/activate', async (req, res) => {
  const db = await getDb();
  const campaign = await db.get<{
    id: string;
    linkedin_account_id: string | null;
    destination_type: string;
    destination_urn: string | null;
    destination_name: string | null;
    timezone: string;
  }>('SELECT * FROM content_campaigns WHERE id = ? AND user_id = ?', [
    req.params.id,
    req.user!.id,
  ]);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }

  const packages = await db.query<{
    id: string;
    campaign_day_id: string;
    day_number: number;
    title: string;
    caption: string;
    hashtags: string;
  }>('SELECT * FROM carousel_packages WHERE campaign_id = ? ORDER BY day_number ASC', [campaign.id]);

  const schedules = await db.query<{
    day_number: number;
    scheduled_at: string;
    timezone: string;
    is_valid: number;
  }>('SELECT * FROM campaign_schedules WHERE campaign_id = ? AND is_valid = 1 ORDER BY day_number ASC', [
    campaign.id,
  ]);

  const scheduleMap = new Map(schedules.map((s) => [s.day_number, s]));
  const now = new Date().toISOString();
  let scheduledCount = 0;

  for (const pkg of packages) {
    const sched = scheduleMap.get(pkg.day_number);
    if (!sched) continue;

    const postId = uuidv4();
    await db.run(
      `INSERT INTO posts
       (id, user_id, linkedin_account_id, destination_type, destination_urn, destination_name, content, hashtags, approval_status, status, scheduled_at, timezone, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', 'scheduled', ?, ?, ?, ?, ?)`,
      [
        postId,
        req.user!.id,
        campaign.linkedin_account_id,
        campaign.destination_type,
        campaign.destination_urn,
        campaign.destination_name,
        pkg.caption,
        pkg.hashtags,
        sched.scheduled_at,
        sched.timezone,
        `campaign:${campaign.id}:day:${pkg.day_number}`,
        now,
        now,
      ]
    );

    await db.run('UPDATE campaign_days SET post_id = ?, status = ?, updated_at = ? WHERE id = ?', [
      postId,
      'scheduled',
      now,
      pkg.campaign_day_id,
    ]);

    await enqueueScheduledPost(postId, req.user!.id, sched.scheduled_at);
    scheduledCount++;
  }

  await db.run("UPDATE content_campaigns SET status = 'active', updated_at = ? WHERE id = ?", [
    now,
    campaign.id,
  ]);

  await db.run(
    `INSERT INTO campaign_execution_logs (id, campaign_id, user_id, action, status, details, created_at)
     VALUES (?, ?, ?, 'activate', 'success', ?, ?)`,
    [uuidv4(), campaign.id, req.user!.id, JSON.stringify({ scheduledCount }), now]
  );

  res.json({ ok: true, scheduledCount, status: 'active' });
});

campaignsRouter.post('/:id/pause', async (req, res) => {
  const db = await getDb();
  const now = new Date().toISOString();
  const days = await db.query<{ post_id: string | null }>(
    'SELECT post_id FROM campaign_days WHERE campaign_id = ? AND user_id = ?',
    [req.params.id, req.user!.id]
  );
  for (const d of days) {
    if (d.post_id) await cancelScheduledJobsForPost(d.post_id);
  }
  await db.run("UPDATE content_campaigns SET status = 'paused', updated_at = ? WHERE id = ? AND user_id = ?", [
    now,
    req.params.id,
    req.user!.id,
  ]);
  res.json({ ok: true, status: 'paused' });
});

campaignsRouter.post('/:id/resume', async (req, res) => {
  const db = await getDb();
  const now = new Date().toISOString();
  const days = await db.query<{ post_id: string | null; scheduled_at: string | null }>(
    `SELECT d.post_id, p.scheduled_at
     FROM campaign_days d
     JOIN posts p ON p.id = d.post_id
     WHERE d.campaign_id = ? AND d.user_id = ? AND p.status = 'scheduled'`,
    [req.params.id, req.user!.id]
  );
  for (const d of days) {
    if (d.post_id && d.scheduled_at) {
      await enqueueScheduledPost(d.post_id, req.user!.id, d.scheduled_at);
    }
  }
  await db.run("UPDATE content_campaigns SET status = 'active', updated_at = ? WHERE id = ? AND user_id = ?", [
    now,
    req.params.id,
    req.user!.id,
  ]);
  res.json({ ok: true, status: 'active' });
});

campaignsRouter.delete('/:id', async (req, res) => {
  const db = await getDb();
  const result = await db.run('DELETE FROM content_campaigns WHERE id = ? AND user_id = ?', [
    req.params.id,
    req.user!.id,
  ]);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Campaign not found' });
    return;
  }
  res.json({ ok: true });
});
