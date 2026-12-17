import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { getAuth } from 'firebase-admin/auth';
import { ensureDb, isFirestoreEnabled, readDb, writeDb } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const PORT = process.env.PORT || 5000;
const UPLOADS_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Supabase Storage client (optional until env vars are configured)
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_BUCKET = process.env.SUPABASE_BUCKET || 'herobanner';

const supabase =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

function isSupabaseEnabled() {
  return Boolean(supabase);
}

await ensureDb();

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function getAllowedAdminEmails() {
  const raw = process.env.ADMIN_EMAIL || 'aretravelsservice@gmail.com';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function getFirebaseProjectId() {
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  const saFile = path.join(__dirname, 'firebase-service-account.json');
  if (fs.existsSync(saFile)) {
    try {
      return JSON.parse(fs.readFileSync(saFile, 'utf-8')).project_id || '';
    } catch {
      return '';
    }
  }
  return '';
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

function sanitizeSettings(settings) {
  const { adminPassword, ...rest } = settings;
  return rest;
}

async function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized. Please login again.' });
  }
  try {
    const decoded = await getAuth().verifyIdToken(token);
    const email = String(decoded.email || '').toLowerCase();
    const allowed = getAllowedAdminEmails();
    if (!email || !allowed.includes(email)) {
      return res.status(403).json({
        error: `Access denied (${email || 'unknown'}). Only authorized admin can access.`
      });
    }
    req.adminUser = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Session expired or invalid token. Please login again.' });
  }
}

const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// --- PUBLIC ROUTES ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ARE Travels API',
    database: isFirestoreEnabled() ? 'firestore' : 'local-json',
    storage: isSupabaseEnabled() ? 'supabase' : 'local-uploads',
    auth: 'firebase-auth-whitelist'
  });
});

app.get('/api/auth-config', (_req, res) => {
  const projectId = getFirebaseProjectId() || 'are-travels';
  const apiKey = process.env.FIREBASE_WEB_API_KEY || '';
  const authDomain = process.env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
  res.json({
    configured: Boolean(apiKey && projectId),
    firebaseConfig: { apiKey, authDomain, projectId }
  });
});

function sortByOrder(list = []) {
  return list
    .map((srv, idx) => ({ srv, idx }))
    .sort((a, b) => {
      const ordA =
        a.srv.order !== '' && a.srv.order !== null && a.srv.order !== undefined && Number.isFinite(Number(a.srv.order))
          ? Number(a.srv.order)
          : 9999;
      const ordB =
        b.srv.order !== '' && b.srv.order !== null && b.srv.order !== undefined && Number.isFinite(Number(b.srv.order))
          ? Number(b.srv.order)
          : 9999;
      if (ordA !== ordB) return ordA - ordB;
      return a.idx - b.idx;
    })
    .map((item) => item.srv);
}

app.get(
  '/api/site',
  asyncHandler(async (_req, res) => {
    const db = await readDb();
    res.json({
      settings: sanitizeSettings(db.settings),
      slides: sortByOrder(db.slides.filter((s) => s.active !== false)),
      services: sortByOrder(db.services.filter((s) => s.active !== false)),
      checklists: db.checklists
    });
  })
);

app.post(
  '/api/enquiries',
  asyncHandler(async (req, res) => {
    const { name, phone, service, message } = req.body || {};
    if (!name || !phone) {
      return res.status(400).json({ error: 'Name and phone are required' });
    }
    const db = await readDb();
    const enquiry = {
      id: `enq-${Date.now()}`,
      name: String(name).trim(),
      phone: String(phone).trim(),
      service: String(service || 'General Enquiry').trim(),
      message: String(message || '').trim(),
      status: 'New',
      createdAt: new Date().toISOString()
    };
    db.enquiries.unshift(enquiry);
    await writeDb(db);
    res.status(201).json({ ok: true, enquiry });
  })
);

// --- ADMIN AUTH ---

app.post('/api/admin/logout', (_req, res) => {
  res.json({ ok: true });
});

// --- ADMIN DATA ---

app.get(
  '/api/admin/data',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const db = await readDb();
    res.json({
      settings: sanitizeSettings(db.settings),
      slides: db.slides,
      services: db.services,
      checklists: db.checklists,
      enquiries: db.enquiries
    });
  })
);

app.put(
  '/api/admin/settings',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const updates = req.body || {};
    const allowedFields = [
      'brandName',
      'tagline',
      'subTagline',
      'announcement',
      'phone',
      'whatsapp',
      'landline',
      'email',
      'address',
      'badges',
      'adminUsername'
    ];
    for (const key of allowedFields) {
      if (updates[key] !== undefined) {
        db.settings[key] = updates[key];
      }
    }
    if (updates.newPassword && String(updates.newPassword).trim().length >= 4) {
      db.settings.adminPassword = String(updates.newPassword).trim();
    }
    await writeDb(db);
    res.json({ ok: true, settings: sanitizeSettings(db.settings) });
  })
);

app.post(
  '/api/admin/upload',
  requireAuth,
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    const ext = path.extname(req.file.originalname) || '.jpg';
    const safeName = `slide-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;

    if (supabase) {
      const storagePath = `slides/${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from(SUPABASE_BUCKET)
        .upload(storagePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false
        });

      if (uploadError) {
        console.error('Supabase upload error:', uploadError);
        return res.status(500).json({ error: `Supabase upload failed: ${uploadError.message}` });
      }

      const { data: urlData } = supabase.storage
        .from(SUPABASE_BUCKET)
        .getPublicUrl(storagePath);

      return res.json({
        ok: true,
        imageUrl: urlData.publicUrl,
        storage: 'supabase'
      });
    }

    // Fallback: save locally in server/uploads
    fs.writeFileSync(path.join(UPLOADS_DIR, safeName), req.file.buffer);
    res.json({ ok: true, imageUrl: `/uploads/${safeName}`, storage: 'local' });
  })
);

// --- SLIDES CRUD ---

app.post(
  '/api/admin/slides',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const { title, subtitle, badge, ctaText, ctaLink, imageUrl, order, active = true } = req.body || {};
    if (!title || !imageUrl) {
      return res.status(400).json({ error: 'Title and imageUrl are required' });
    }
    const parsedOrder =
      order !== '' && order !== null && order !== undefined && Number.isFinite(Number(order))
        ? Number(order)
        : null;
    const slide = {
      id: `slide-${Date.now()}`,
      title,
      subtitle: subtitle || '',
      badge: badge || '',
      ctaText: ctaText || 'Enquire Now',
      ctaLink: ctaLink || '#services',
      imageUrl,
      order: parsedOrder,
      active: Boolean(active)
    };
    db.slides.push(slide);
    await writeDb(db);
    res.status(201).json({ ok: true, slide });
  })
);

app.put(
  '/api/admin/slides/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const idx = db.slides.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Slide not found' });
    const updates = { ...req.body };
    if ('order' in updates) {
      updates.order =
        updates.order !== '' && updates.order !== null && updates.order !== undefined && Number.isFinite(Number(updates.order))
          ? Number(updates.order)
          : null;
    }
    db.slides[idx] = { ...db.slides[idx], ...updates, id: req.params.id };
    await writeDb(db);
    res.json({ ok: true, slide: db.slides[idx] });
  })
);

app.delete(
  '/api/admin/slides/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    db.slides = db.slides.filter((s) => s.id !== req.params.id);
    await writeDb(db);
    res.json({ ok: true });
  })
);

// --- SERVICES CRUD ---

app.post(
  '/api/admin/services',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const { title, subtitle, category, badge, description, icon, order, active = true } = req.body || {};
    if (!title || !category) {
      return res.status(400).json({ error: 'Title and category are required' });
    }
    const parsedOrder =
      order !== '' && order !== null && order !== undefined && Number.isFinite(Number(order))
        ? Number(order)
        : null;
    const service = {
      id: `srv-${Date.now()}`,
      title,
      subtitle: subtitle || '',
      category,
      badge: badge || '',
      description: description || '',
      icon: icon || 'Globe',
      order: parsedOrder,
      active: Boolean(active)
    };
    db.services.push(service);
    await writeDb(db);
    res.status(201).json({ ok: true, service });
  })
);

app.put(
  '/api/admin/services/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const idx = db.services.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Service not found' });
    const updates = { ...req.body };
    if ('order' in updates) {
      updates.order =
        updates.order !== '' && updates.order !== null && updates.order !== undefined && Number.isFinite(Number(updates.order))
          ? Number(updates.order)
          : null;
    }
    db.services[idx] = { ...db.services[idx], ...updates, id: req.params.id };
    await writeDb(db);
    res.json({ ok: true, service: db.services[idx] });
  })
);

app.delete(
  '/api/admin/services/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    db.services = db.services.filter((s) => s.id !== req.params.id);
    await writeDb(db);
    res.json({ ok: true });
  })
);

// --- CHECKLISTS CRUD ---

app.post(
  '/api/admin/checklists',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const { title, items } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Title is required' });
    const checklist = {
      id: `chk-${Date.now()}`,
      title,
      items: Array.isArray(items) ? items : []
    };
    db.checklists.push(checklist);
    await writeDb(db);
    res.status(201).json({ ok: true, checklist });
  })
);

app.put(
  '/api/admin/checklists/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const idx = db.checklists.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Checklist not found' });
    db.checklists[idx] = { ...db.checklists[idx], ...req.body, id: req.params.id };
    await writeDb(db);
    res.json({ ok: true, checklist: db.checklists[idx] });
  })
);

app.delete(
  '/api/admin/checklists/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    db.checklists = db.checklists.filter((c) => c.id !== req.params.id);
    await writeDb(db);
    res.json({ ok: true });
  })
);

// --- ENQUIRIES ---

app.put(
  '/api/admin/enquiries/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    const idx = db.enquiries.findIndex((e) => e.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Enquiry not found' });
    db.enquiries[idx] = { ...db.enquiries[idx], ...req.body, id: req.params.id };
    await writeDb(db);
    res.json({ ok: true, enquiry: db.enquiries[idx] });
  })
);

app.delete(
  '/api/admin/enquiries/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await readDb();
    db.enquiries = db.enquiries.filter((e) => e.id !== req.params.id);
    await writeDb(db);
    res.json({ ok: true });
  })
);

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err.message || 'Internal Server Error' });
});

// Serve pure HTML/CSS/JS public website & admin panel
const publicDir = path.join(__dirname, '..', 'public');
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
  app.get('/admin', (_req, res) => {
    res.sendFile(path.join(publicDir, 'admin.html'));
  });
  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`ARE Travels server running on http://localhost:${PORT}`);
  console.log(`Storage: ${isSupabaseEnabled() ? 'Supabase Storage' : 'Local /uploads fallback'}`);
});
