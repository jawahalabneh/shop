const COOKIE_NAME = "jawaha_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str) {
  const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function sha256Bytes(value) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(String(value)));
  return new Uint8Array(hash);
}

export async function timingSafeEqual(a, b) {
  // Hash both values first so length differences cannot leak timing info
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let i = 0; i < hashA.length; i++) {
    diff |= hashA[i] ^ hashB[i];
  }
  return diff === 0;
}

function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  const parts = header.split(";");
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) return part.slice(eq + 1).trim();
  }
  return null;
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export async function createSessionCookie(request, env) {
  if (!env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET غير مضبوط في إعدادات Cloudflare.");
  }
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    role: "admin",
    iat: now,
    exp: now + SESSION_MAX_AGE,
  };
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(env.SESSION_SECRET);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sig));

  const isHttps = request.url.startsWith("https://");
  const attrs = [
    `${COOKIE_NAME}=${payloadB64}.${sigB64}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function clearSessionCookie(request) {
  const isHttps = request.url.startsWith("https://");
  const attrs = [
    `${COOKIE_NAME}=`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    "Max-Age=0",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export async function verifySession(request, env) {
  if (!env.SESSION_SECRET) return false;
  const raw = getCookie(request, COOKIE_NAME);
  if (!raw) return false;
  const dot = raw.indexOf(".");
  if (dot === -1) return false;

  const payloadB64 = raw.slice(0, dot);
  const sigB64 = raw.slice(dot + 1);
  if (!payloadB64 || !sigB64) return false;

  try {
    const key = await importHmacKey(env.SESSION_SECRET);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(payloadB64));
    if (!valid) return false;

    const payload = JSON.parse(decoder.decode(fromBase64Url(payloadB64)));
    const now = Math.floor(Date.now() / 1000);
    if (!payload || payload.role !== "admin" || typeof payload.exp !== "number" || payload.exp < now) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function requireAuth(request, env) {
  const ok = await verifySession(request, env);
  if (!ok) {
    return jsonResponse({ error: "غير مصرح — يرجى تسجيل الدخول أولاً." }, 401);
  }
  return null;
}

export function validateSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  const reqOrigin = new URL(request.url).origin;
  return origin === reqOrigin;
}
