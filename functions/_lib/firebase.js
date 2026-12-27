import { DEFAULT_DB } from './defaults.js';

const encoder = new TextEncoder();

function base64UrlEncode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem) {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function parseServiceAccount(env) {
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return {
      project_id: env.FIREBASE_PROJECT_ID,
      client_email: env.FIREBASE_CLIENT_EMAIL,
      private_key: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    };
  }
  return null;
}

let cachedToken = null;
let cachedTokenExp = 0;

async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && now < cachedTokenExp - 60) {
    return cachedToken;
  }

  const header = { alg: 'RS256', typ: 'JWT' };
  const claimSet = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  };

  const unsignedJwt =
    `${base64UrlEncode(encoder.encode(JSON.stringify(header)))}.` +
    `${base64UrlEncode(encoder.encode(JSON.stringify(claimSet)))}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    encoder.encode(unsignedJwt)
  );

  const jwt = `${unsignedJwt}.${base64UrlEncode(new Uint8Array(signature))}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firebase OAuth error: ${errText}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  cachedTokenExp = now + (data.expires_in || 3600);
  return cachedToken;
}

// --- Firestore Value <-> JS Conversion ---
function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(fv) {
  if (!fv) return null;
  if ('nullValue' in fv) return null;
  if ('booleanValue' in fv) return fv.booleanValue;
  if ('integerValue' in fv) return Number(fv.integerValue);
  if ('doubleValue' in fv) return Number(fv.doubleValue);
  if ('stringValue' in fv) return fv.stringValue;
  if ('arrayValue' in fv) {
    return (fv.arrayValue.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in fv) {
    const obj = {};
    for (const [k, v] of Object.entries(fv.mapValue.fields || {})) {
      obj[k] = fromFirestoreValue(v);
    }
    return obj;
  }
  return null;
}

function docUrl(sa, collection, docId) {
  return `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents/${collection}/${docId}`;
}

async function getDoc(sa, token, collection, docId) {
  const res = await fetch(docUrl(sa, collection, docId), {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore GET ${docId} failed (${res.status}): ${await res.text()}`);
  }
  const json = await res.json();
  return fromFirestoreValue({ mapValue: { fields: json.fields || {} } });
}

async function setDoc(sa, token, collection, docId, obj) {
  const fields = toFirestoreValue(obj).mapValue.fields;
  const res = await fetch(docUrl(sa, collection, docId), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields })
  });
  if (!res.ok) {
    throw new Error(`Firestore PATCH ${docId} failed (${res.status}): ${await res.text()}`);
  }
}

export function isFirebaseConfigured(env) {
  return Boolean(parseServiceAccount(env));
}

export async function readDb(env) {
  const sa = parseServiceAccount(env);
  if (!sa) {
    throw new Error('Firebase credentials not configured in Cloudflare Environment Variables.');
  }

  const collection = env.FIRESTORE_COLLECTION || 'are_travels';
  const token = await getAccessToken(sa);

  let [slidesDoc, servicesDoc, checklistsDoc, enquiriesDoc, announcementsDoc, trackingDoc] = await Promise.all([
    getDoc(sa, token, collection, 'slides'),
    getDoc(sa, token, collection, 'services'),
    getDoc(sa, token, collection, 'checklists'),
    getDoc(sa, token, collection, 'enquiries'),
    getDoc(sa, token, collection, 'announcements'),
    getDoc(sa, token, collection, 'tracking')
  ]);

  // Auto-seed Firestore on first access if empty
  if (!servicesDoc) {
    await writeDb(env, DEFAULT_DB);
    return structuredClone(DEFAULT_DB);
  }

  return {
    settings: DEFAULT_DB.settings,
    announcements: announcementsDoc || DEFAULT_DB.announcements,
    slides: slidesDoc?.items || DEFAULT_DB.slides,
    services: servicesDoc?.items || DEFAULT_DB.services,
    checklists: checklistsDoc?.items || DEFAULT_DB.checklists,
    enquiries: enquiriesDoc?.items || [],
    tracking: trackingDoc?.items || []
  };
}

export async function writeDb(env, data) {
  const sa = parseServiceAccount(env);
  if (!sa) {
    throw new Error('Firebase credentials not configured in Cloudflare Environment Variables.');
  }

  const collection = env.FIRESTORE_COLLECTION || 'are_travels';
  const token = await getAccessToken(sa);

  await Promise.all([
    setDoc(sa, token, collection, 'announcements', data.announcements || DEFAULT_DB.announcements),
    setDoc(sa, token, collection, 'slides', { items: data.slides || [] }),
    setDoc(sa, token, collection, 'services', { items: data.services || [] }),
    setDoc(sa, token, collection, 'checklists', { items: data.checklists || [] }),
    setDoc(sa, token, collection, 'enquiries', { items: data.enquiries || [] }),
    setDoc(sa, token, collection, 'tracking', { items: data.tracking || [] })
  ]);
}

export async function readTrackingOnly(env) {
  const sa = parseServiceAccount(env);
  if (!sa) {
    throw new Error('Firebase credentials not configured in Cloudflare Environment Variables.');
  }
  const collection = env.FIRESTORE_COLLECTION || 'are_travels';
  const token = await getAccessToken(sa);
  const trackingDoc = await getDoc(sa, token, collection, 'tracking');
  return trackingDoc?.items || [];
}

export async function writeTrackingOnly(env, items) {
  const sa = parseServiceAccount(env);
  if (!sa) {
    throw new Error('Firebase credentials not configured in Cloudflare Environment Variables.');
  }
  const collection = env.FIRESTORE_COLLECTION || 'are_travels';
  const token = await getAccessToken(sa);
  await setDoc(sa, token, collection, 'tracking', { items: items || [] });
}
