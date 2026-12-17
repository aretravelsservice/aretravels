const encoder = new TextEncoder();
const JWK_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let cachedJwks = null;
let cachedJwksExp = 0;

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getGoogleJwks() {
  const now = Date.now();
  if (cachedJwks && now < cachedJwksExp) {
    return cachedJwks;
  }
  const res = await fetch(JWK_URL);
  if (!res.ok) {
    throw new Error('Failed to fetch Google public keys');
  }
  const data = await res.json();
  cachedJwks = data.keys || [];
  cachedJwksExp = now + 60 * 60 * 1000; // Cache 1 hour
  return cachedJwks;
}

export function getAllowedAdminEmails(env) {
  const raw = env.ADMIN_EMAIL || 'aretravelsservice@gmail.com';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function getFirebaseProjectId(env) {
  if (env.FIREBASE_PROJECT_ID) return env.FIREBASE_PROJECT_ID;
  if (env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON).project_id;
    } catch {
      return '';
    }
  }
  return '';
}

export async function verifyFirebaseIdToken(token, env) {
  if (!token || token.split('.').length !== 3) {
    return { ok: false, status: 401, error: 'Missing or invalid auth token.' };
  }

  const projectId = getFirebaseProjectId(env);
  if (!projectId) {
    return { ok: false, status: 500, error: 'Firebase project ID not configured.' };
  }

  try {
    const [headerB64, payloadB64, sigB64] = token.split('.');
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(headerB64)));
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));

    if (header.alg !== 'RS256' || !header.kid) {
      return { ok: false, status: 401, error: 'Invalid token header.' };
    }

    const jwks = await getGoogleJwks();
    const jwk = jwks.find((k) => k.kid === header.kid);
    if (!jwk) {
      return { ok: false, status: 401, error: 'Unknown signing key.' };
    }

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      base64UrlDecode(sigB64),
      encoder.encode(`${headerB64}.${payloadB64}`)
    );

    if (!valid) {
      return { ok: false, status: 401, error: 'Invalid token signature.' };
    }

    const now = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) {
      return { ok: false, status: 401, error: 'Token audience mismatch.' };
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      return { ok: false, status: 401, error: 'Token issuer mismatch.' };
    }
    if (!payload.sub || !payload.exp || payload.exp <= now) {
      return { ok: false, status: 401, error: 'Session expired. Please login again.' };
    }

    const allowedEmails = getAllowedAdminEmails(env);
    const userEmail = String(payload.email || '').toLowerCase();
    if (!userEmail || !allowedEmails.includes(userEmail)) {
      return {
        ok: false,
        status: 403,
        error: `Access denied (${userEmail || 'unknown'}). Only authorized admin can access.`
      };
    }

    return { ok: true, user: payload };
  } catch (err) {
    return { ok: false, status: 401, error: err.message || 'Authentication failed.' };
  }
}
