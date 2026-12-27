import { isFirebaseConfigured, readDb, writeDb, readTrackingOnly, writeTrackingOnly } from '../_lib/firebase.js';
import { getFirebaseProjectId, verifyFirebaseIdToken } from '../_lib/auth.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS
    }
  });
}

function sanitizeSettings(settings) {
  const { adminPassword, ...rest } = settings || {};
  return rest;
}

function normalizePhone10(phone = '') {
  return String(phone).replace(/\D/g, '').slice(-10);
}

function generateTrackingId(existing = []) {
  const year = new Date().getFullYear();
  const used = new Set(existing.map((t) => String(t.trackingId || '').toUpperCase()));
  for (let i = 0; i < 20; i++) {
    const num = 10000 + Math.floor(Math.random() * 90000);
    const candidate = `ARETRV-${year}-${num}`;
    if (!used.has(candidate)) return candidate;
  }
  return `ARETRV-${year}-${String(Date.now()).slice(-5)}`;
}

async function requireAdminAuth(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  return verifyFirebaseIdToken(token, env);
}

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

const DOC_BUCKET = 'enquiry-docs';
const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

async function ensurePrivateDocBucket(supabaseUrl, supabaseKey) {
  await fetch(`${supabaseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${supabaseKey}`,
      apikey: supabaseKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ id: DOC_BUCKET, name: DOC_BUCKET, public: false })
  }).catch(() => {});
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return json({ ok: true }, 204);
  }

  const url = new URL(request.url);
  const apiPath = url.pathname.replace(/^\/api/, '') || '/';
  const method = request.method.toUpperCase();

  try {
    // --- HEALTH ---
    if (method === 'GET' && apiPath === '/health') {
      const hasSupabase = Boolean(
        env.SUPABASE_URL && (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY)
      );
      return json({
        ok: true,
        service: 'ARE Travels API (Cloudflare Pages)',
        database: isFirebaseConfigured(env) ? 'firestore' : 'not-configured',
        storage: hasSupabase ? 'supabase' : 'not-configured',
        auth: 'firebase-auth-whitelist'
      });
    }

    // --- PUBLIC FIREBASE WEB AUTH CONFIG ---
    if (method === 'GET' && apiPath === '/auth-config') {
      const projectId = getFirebaseProjectId(env) || 'are-travels';
      const apiKey = env.FIREBASE_WEB_API_KEY || '';
      const authDomain = env.FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
      return json({
        configured: Boolean(apiKey && projectId),
        firebaseConfig: { apiKey, authDomain, projectId }
      });
    }

    // --- PUBLIC SITE DATA ---
    if (method === 'GET' && apiPath === '/site') {
      const db = await readDb(env);
      return json({
        settings: sanitizeSettings(db.settings),
        announcements: {
          tickerText: db.announcements?.tickerText || '',
          cards: (db.announcements?.cards || []).filter((c) => c.active !== false)
        },
        slides: sortByOrder((db.slides || []).filter((s) => s.active !== false)),
        services: sortByOrder((db.services || []).filter((s) => s.active !== false)),
        checklists: db.checklists || []
      });
    }

    // --- PUBLIC ENQUIRY (supports JSON or multipart/form-data with optional document) ---
    if (method === 'POST' && apiPath === '/enquiries') {
      const contentType = request.headers.get('content-type') || '';
      let name = '';
      let phone = '';
      let service = '';
      let message = '';
      let docFile = null;

      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        name = String(form.get('name') || '');
        phone = String(form.get('phone') || '');
        service = String(form.get('service') || '');
        message = String(form.get('message') || '');
        const fileEntry = form.get('document');
        if (fileEntry && typeof fileEntry !== 'string' && fileEntry.size > 0) {
          docFile = fileEntry;
        }
      } else {
        const body = await request.json().catch(() => ({}));
        name = body.name || '';
        phone = body.phone || '';
        service = body.service || '';
        message = body.message || '';
      }

      const cleanPhone = String(phone || '').replace(/\D/g, '');
      if (!name.trim() || !/^\d{10}$/.test(cleanPhone)) {
        return json({ error: 'Name and valid 10-digit mobile number are required' }, 400);
      }

      let docMeta = null;
      if (docFile) {
        if (!ALLOWED_DOC_MIMES.has(docFile.type)) {
          return json({ error: 'Only PDF, JPG, PNG or WEBP files are allowed' }, 400);
        }
        if (docFile.size > 5 * 1024 * 1024) {
          return json({ error: 'Document must be 5 MB or smaller' }, 400);
        }
        const supabaseUrl = env.SUPABASE_URL;
        const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
        if (!supabaseUrl || !supabaseKey) {
          return json({ error: 'Document storage not configured' }, 500);
        }

        await ensurePrivateDocBucket(supabaseUrl, supabaseKey);
        const origName = docFile.name || 'document';
        const dotIdx = origName.lastIndexOf('.');
        const ext = dotIdx !== -1 ? origName.slice(dotIdx) : docFile.type === 'application/pdf' ? '.pdf' : '.jpg';
        const storagePath = `enquiries/doc-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;

        const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/${DOC_BUCKET}/${storagePath}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${supabaseKey}`,
            apikey: supabaseKey,
            'Content-Type': docFile.type || 'application/octet-stream',
            'x-upsert': 'false'
          },
          body: await docFile.arrayBuffer()
        });
        if (!uploadRes.ok) {
          const errMsg = await uploadRes.text();
          return json({ error: `Document upload failed: ${errMsg}` }, 500);
        }
        docMeta = {
          docPath: storagePath,
          docName: origName,
          docMime: docFile.type
        };
      }

      const db = await readDb(env);
      const enquiry = {
        id: `enq-${Date.now()}`,
        name: String(name).trim(),
        phone: String(phone).trim(),
        service: String(service || 'General Enquiry').trim(),
        message: String(message || '').trim(),
        ...(docMeta || {}),
        status: 'New',
        createdAt: new Date().toISOString()
      };
      db.enquiries.unshift(enquiry);
      await writeDb(env, db);
      return json({ ok: true, enquiry }, 201);
    }

    // POST /api/track (Public — requires matching Tracking ID + Registered Mobile Number)
    if (method === 'POST' && apiPath === '/track') {
      const { trackingId, phone } = await request.json().catch(() => ({}));
      const cleanId = String(trackingId || '').trim().toUpperCase();
      const cleanPhone = normalizePhone10(phone);
      if (!cleanId || cleanPhone.length < 10) {
        return json({ error: 'Valid Tracking ID and 10-digit Mobile Number are required' }, 400);
      }
      const list = await readTrackingOnly(env);
      const record = list.find(
        (item) =>
          String(item.trackingId || '').toUpperCase() === cleanId &&
          normalizePhone10(item.phone) === cleanPhone
      );
      if (!record) {
        return json({ error: 'No matching application found. Please check your Tracking ID and Mobile Number.' }, 404);
      }
      return json({
        ok: true,
        tracking: {
          trackingId: record.trackingId,
          customerName: record.customerName,
          service: record.service,
          status: record.status,
          remark: record.remark || '',
          history: record.history || [],
          createdAt: record.createdAt,
          updatedAt: record.updatedAt
        }
      });
    }

    if (method === 'POST' && apiPath === '/admin/logout') {
      return json({ ok: true });
    }

    // --- PROTECTED ADMIN ROUTES (Firebase Auth + Email Whitelist) ---
    if (apiPath.startsWith('/admin')) {
      const authResult = await requireAdminAuth(request, env);
      if (!authResult.ok) {
        return json({ error: authResult.error }, authResult.status);
      }

      // --- FAST TRACKING CRUD (touches only the tracking Firestore doc) ---
      if (method === 'POST' && apiPath === '/admin/tracking') {
        const body = await request.json().catch(() => ({}));
        const { customerName, phone, service, status = 'Received', remark = '', enquiryId = '' } = body;
        if (!customerName || !phone || !service) {
          return json({ error: 'Customer name, phone, and service are required' }, 400);
        }
        const list = await readTrackingOnly(env);
        const now = new Date().toISOString();
        const record = {
          id: `trk-${Date.now()}`,
          trackingId: generateTrackingId(list),
          customerName: String(customerName).trim(),
          phone: String(phone).trim(),
          service: String(service).trim(),
          status: String(status).trim() || 'Received',
          remark: String(remark || '').trim(),
          enquiryId: String(enquiryId || '').trim(),
          history: [{ status: String(status).trim() || 'Received', remark: String(remark || '').trim(), at: now }],
          createdAt: now,
          updatedAt: now
        };
        const updatedList = [record, ...list];
        await writeTrackingOnly(env, updatedList);
        return json({ ok: true, tracking: record }, 201);
      }

      const fastTrackingMatch = apiPath.match(/^\/admin\/tracking\/([^/]+)$/);
      if (fastTrackingMatch) {
        const id = decodeURIComponent(fastTrackingMatch[1]);
        const list = await readTrackingOnly(env);
        if (method === 'PUT') {
          const idx = list.findIndex((t) => t.id === id);
          if (idx === -1) return json({ error: 'Tracking record not found' }, 404);
          const body = await request.json().catch(() => ({}));
          const prev = list[idx];
          const nextStatus = body.status !== undefined ? String(body.status).trim() : prev.status;
          const nextRemark = body.remark !== undefined ? String(body.remark).trim() : prev.remark;
          const now = new Date().toISOString();
          const history = Array.isArray(prev.history) ? [...prev.history] : [];
          if (nextStatus !== prev.status || nextRemark !== prev.remark) {
            history.unshift({ status: nextStatus, remark: nextRemark, at: now });
          }
          list[idx] = {
            ...prev,
            customerName: body.customerName !== undefined ? String(body.customerName).trim() : prev.customerName,
            phone: body.phone !== undefined ? String(body.phone).trim() : prev.phone,
            service: body.service !== undefined ? String(body.service).trim() : prev.service,
            status: nextStatus,
            remark: nextRemark,
            history,
            updatedAt: now,
            id
          };
          await writeTrackingOnly(env, list);
          return json({ ok: true, tracking: list[idx] });
        }
        if (method === 'DELETE') {
          await writeTrackingOnly(env, list.filter((t) => t.id !== id));
          return json({ ok: true });
        }
      }

      const db = await readDb(env);

      // GET /api/admin/data
      if (method === 'GET' && apiPath === '/admin/data') {
        return json({
          user: { email: authResult.user.email },
          settings: sanitizeSettings(db.settings),
          slides: db.slides,
          services: db.services,
          checklists: db.checklists,
          enquiries: db.enquiries,
          tracking: db.tracking || [],
          announcements: db.announcements || { tickerText: '', cards: [] }
        });
      }

      // PUT /api/admin/settings
      if (method === 'PUT' && apiPath === '/admin/settings') {
        const updates = await request.json().catch(() => ({}));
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
          'badges'
        ];
        for (const key of allowedFields) {
          if (updates[key] !== undefined) {
            db.settings[key] = updates[key];
          }
        }
        await writeDb(env, db);
        return json({ ok: true, settings: sanitizeSettings(db.settings) });
      }

      // POST /api/admin/upload (Supabase Storage)
      if (method === 'POST' && apiPath === '/admin/upload') {
        const supabaseUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
        const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || '';
        const bucket = env.SUPABASE_BUCKET || 'herobanner';

        if (!supabaseUrl || !supabaseKey) {
          return json({ error: 'Supabase Storage env vars not configured' }, 500);
        }

        const formData = await request.formData();
        const file = formData.get('image');
        if (!file || typeof file === 'string') {
          return json({ error: 'No image uploaded' }, 400);
        }

        const origName = file.name || 'banner.jpg';
        const dotIdx = origName.lastIndexOf('.');
        const ext = dotIdx !== -1 ? origName.slice(dotIdx) : '.jpg';
        const safeName = `slide-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
        const storagePath = `slides/${safeName}`;

        const uploadRes = await fetch(
          `${supabaseUrl}/storage/v1/object/${bucket}/${storagePath}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${supabaseKey}`,
              apikey: supabaseKey,
              'Content-Type': file.type || 'image/jpeg',
              'x-upsert': 'false'
            },
            body: await file.arrayBuffer()
          }
        );

        if (!uploadRes.ok) {
          const errMsg = await uploadRes.text();
          return json({ error: `Supabase upload failed: ${errMsg}` }, 500);
        }

        const publicUrl = `${supabaseUrl}/storage/v1/object/public/${bucket}/${storagePath}`;
        return json({ ok: true, imageUrl: publicUrl, storage: 'supabase' });
      }

      // --- SLIDES CRUD ---
      if (method === 'POST' && apiPath === '/admin/slides') {
        const { title, subtitle, badge, ctaText, ctaLink, imageUrl, order, active = true } =
          await request.json().catch(() => ({}));
        if (!title || !imageUrl) {
          return json({ error: 'Title and imageUrl are required' }, 400);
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
        await writeDb(env, db);
        return json({ ok: true, slide }, 201);
      }

      const slideMatch = apiPath.match(/^\/admin\/slides\/([^/]+)$/);
      if (slideMatch) {
        const id = decodeURIComponent(slideMatch[1]);
        if (method === 'PUT') {
          const idx = db.slides.findIndex((s) => s.id === id);
          if (idx === -1) return json({ error: 'Slide not found' }, 404);
          const body = await request.json().catch(() => ({}));
          const updates = { ...body };
          if ('order' in updates) {
            updates.order =
              updates.order !== '' &&
              updates.order !== null &&
              updates.order !== undefined &&
              Number.isFinite(Number(updates.order))
                ? Number(updates.order)
                : null;
          }
          db.slides[idx] = { ...db.slides[idx], ...updates, id };
          await writeDb(env, db);
          return json({ ok: true, slide: db.slides[idx] });
        }
        if (method === 'DELETE') {
          db.slides = db.slides.filter((s) => s.id !== id);
          await writeDb(env, db);
          return json({ ok: true });
        }
      }

      // --- SERVICES CRUD ---
      if (method === 'POST' && apiPath === '/admin/services') {
        const { title, subtitle, category, badge, description, icon, order, active = true } =
          await request.json().catch(() => ({}));
        if (!title || !category) {
          return json({ error: 'Title and category are required' }, 400);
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
        await writeDb(env, db);
        return json({ ok: true, service }, 201);
      }

      const serviceMatch = apiPath.match(/^\/admin\/services\/([^/]+)$/);
      if (serviceMatch) {
        const id = decodeURIComponent(serviceMatch[1]);
        if (method === 'PUT') {
          const idx = db.services.findIndex((s) => s.id === id);
          if (idx === -1) return json({ error: 'Service not found' }, 404);
          const body = await request.json().catch(() => ({}));
          const updates = { ...body };
          if ('order' in updates) {
            updates.order =
              updates.order !== '' &&
              updates.order !== null &&
              updates.order !== undefined &&
              Number.isFinite(Number(updates.order))
                ? Number(updates.order)
                : null;
          }
          db.services[idx] = { ...db.services[idx], ...updates, id };
          await writeDb(env, db);
          return json({ ok: true, service: db.services[idx] });
        }
        if (method === 'DELETE') {
          db.services = db.services.filter((s) => s.id !== id);
          await writeDb(env, db);
          return json({ ok: true });
        }
      }

      // --- ANNOUNCEMENTS CRUD ---
      if (method === 'PUT' && apiPath === '/admin/announcements/ticker') {
        const body = await request.json().catch(() => ({}));
        const tickerText = String(body.tickerText || '').trim();
        if (!tickerText) return json({ error: 'Ticker text is required' }, 400);
        db.announcements = {
          tickerText,
          cards: db.announcements?.cards || []
        };
        await writeDb(env, db);
        return json({ ok: true, announcements: db.announcements });
      }

      if (method === 'POST' && apiPath === '/admin/announcements/cards') {
        const { title, badge, message, active = true } = await request.json().catch(() => ({}));
        if (!title || !message) {
          return json({ error: 'Title and message are required' }, 400);
        }
        const card = {
          id: `ann-${Date.now()}`,
          title: String(title).trim(),
          badge: String(badge || 'UPDATE').trim(),
          message: String(message).trim(),
          active: Boolean(active),
          createdAt: new Date().toISOString()
        };
        const prevCards = db.announcements?.cards || [];
        db.announcements = {
          tickerText: db.announcements?.tickerText || '',
          cards: [card, ...prevCards]
        };
        await writeDb(env, db);
        return json({ ok: true, card }, 201);
      }

      const annCardMatch = apiPath.match(/^\/admin\/announcements\/cards\/([^/]+)$/);
      if (annCardMatch) {
        const id = decodeURIComponent(annCardMatch[1]);
        const cards = db.announcements?.cards || [];
        if (method === 'PUT') {
          const idx = cards.findIndex((c) => c.id === id);
          if (idx === -1) return json({ error: 'Announcement card not found' }, 404);
          const body = await request.json().catch(() => ({}));
          cards[idx] = { ...cards[idx], ...body, id };
          db.announcements = {
            tickerText: db.announcements?.tickerText || '',
            cards
          };
          await writeDb(env, db);
          return json({ ok: true, card: cards[idx] });
        }
        if (method === 'DELETE') {
          db.announcements = {
            tickerText: db.announcements?.tickerText || '',
            cards: cards.filter((c) => c.id !== id)
          };
          await writeDb(env, db);
          return json({ ok: true });
        }
      }

      // --- CHECKLISTS CRUD ---
      if (method === 'POST' && apiPath === '/admin/checklists') {
        const { title, items } = await request.json().catch(() => ({}));
        if (!title) return json({ error: 'Title is required' }, 400);
        const checklist = {
          id: `chk-${Date.now()}`,
          title,
          items: Array.isArray(items) ? items : []
        };
        db.checklists.push(checklist);
        await writeDb(env, db);
        return json({ ok: true, checklist }, 201);
      }

      const checklistMatch = apiPath.match(/^\/admin\/checklists\/([^/]+)$/);
      if (checklistMatch) {
        const id = decodeURIComponent(checklistMatch[1]);
        if (method === 'PUT') {
          const idx = db.checklists.findIndex((c) => c.id === id);
          if (idx === -1) return json({ error: 'Checklist not found' }, 404);
          const body = await request.json().catch(() => ({}));
          db.checklists[idx] = { ...db.checklists[idx], ...body, id };
          await writeDb(env, db);
          return json({ ok: true, checklist: db.checklists[idx] });
        }
        if (method === 'DELETE') {
          db.checklists = db.checklists.filter((c) => c.id !== id);
          await writeDb(env, db);
          return json({ ok: true });
        }
      }

      // --- ENQUIRIES CRUD & PRIVATE DOCUMENT DOWNLOAD ---
      const enquiryDocMatch = apiPath.match(/^\/admin\/enquiries\/([^/]+)\/document$/);
      if (enquiryDocMatch && method === 'GET') {
        const id = decodeURIComponent(enquiryDocMatch[1]);
        const enquiry = db.enquiries.find((e) => e.id === id);
        if (!enquiry || !enquiry.docPath) {
          return json({ error: 'Document not found' }, 404);
        }
        const supabaseUrl = env.SUPABASE_URL;
        const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
        if (!supabaseUrl || !supabaseKey) {
          return json({ error: 'Storage not configured' }, 500);
        }
        const dlRes = await fetch(`${supabaseUrl}/storage/v1/object/${DOC_BUCKET}/${enquiry.docPath}`, {
          headers: {
            Authorization: `Bearer ${supabaseKey}`,
            apikey: supabaseKey
          }
        });
        if (!dlRes.ok) {
          const errText = await dlRes.text().catch(() => '');
          return json({ error: `Failed to fetch document (${dlRes.status}): ${errText}` }, 500);
        }
        const fileBytes = await dlRes.arrayBuffer();
        const safeDownloadName = String(enquiry.docName || 'document').replace(/[^a-zA-Z0-9._-]/g, '_');
        return new Response(fileBytes, {
          status: 200,
          headers: {
            'Content-Type': enquiry.docMime || 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
            ...CORS_HEADERS
          }
        });
      }

      const enquiryMatch = apiPath.match(/^\/admin\/enquiries\/([^/]+)$/);
      if (enquiryMatch) {
        const id = decodeURIComponent(enquiryMatch[1]);
        if (method === 'PUT') {
          const idx = db.enquiries.findIndex((e) => e.id === id);
          if (idx === -1) return json({ error: 'Enquiry not found' }, 404);
          const body = await request.json().catch(() => ({}));
          db.enquiries[idx] = { ...db.enquiries[idx], ...body, id };
          await writeDb(env, db);
          return json({ ok: true, enquiry: db.enquiries[idx] });
        }
        if (method === 'DELETE') {
          const target = db.enquiries.find((e) => e.id === id);
          if (target?.docPath) {
            const supabaseUrl = env.SUPABASE_URL;
            const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY;
            if (supabaseUrl && supabaseKey) {
              await fetch(`${supabaseUrl}/storage/v1/object/${DOC_BUCKET}/${target.docPath}`, {
                method: 'DELETE',
                headers: {
                  Authorization: `Bearer ${supabaseKey}`,
                  apikey: supabaseKey
                }
              }).catch(() => {});
            }
          }
          db.enquiries = db.enquiries.filter((e) => e.id !== id);
          await writeDb(env, db);
          return json({ ok: true });
        }
      }
    }

    return json({ error: 'Not found' }, 404);
  } catch (err) {
    return json({ error: err.message || 'Internal Server Error' }, 500);
  }
}
