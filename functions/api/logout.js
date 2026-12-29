import { clearSessionCookie, jsonResponse, validateSameOrigin } from "./_lib/auth.js";

export async function onRequestPost({ request }) {
  if (!validateSameOrigin(request)) {
    return jsonResponse({ error: "طلب غير مسموح (Origin mismatch)." }, 403);
  }
  const cookie = clearSessionCookie(request);
  return jsonResponse({ ok: true }, 200, { "Set-Cookie": cookie });
}
