import { jsonResponse, requireAuth, validateSameOrigin } from "./_lib/auth.js";
import { isValidImagePath, writeImageFile } from "./_lib/github.js";

const MAX_BASE64_LENGTH = 4 * 1024 * 1024; // ~3 MB decoded image limit

export async function onRequestPost({ request, env }) {
  if (!validateSameOrigin(request)) {
    return jsonResponse({ error: "طلب غير مسموح (Origin mismatch)." }, 403);
  }
  const denied = await requireAuth(request, env);
  if (denied) return denied;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "صيغة الطلب غير صالحة." }, 400);
  }

  const { path, base64Content, message } = body || {};
  if (!isValidImagePath(path)) {
    return jsonResponse({ error: "مسار الصورة غير صالح أو غير مسموح." }, 400);
  }
  if (typeof base64Content !== "string" || !base64Content.length) {
    return jsonResponse({ error: "محتوى الصورة مفقود." }, 400);
  }
  if (base64Content.length > MAX_BASE64_LENGTH) {
    return jsonResponse({ error: "حجم الصورة كبير جداً." }, 413);
  }

  try {
    const commitMsg = typeof message === "string" && message.trim()
      ? message.trim()
      : `رفع صورة: ${path}`;
    await writeImageFile(env, path, base64Content, commitMsg);
    return jsonResponse({ ok: true, path });
  } catch (err) {
    const status = err.message.includes("تعارض") ? 409 : 502;
    return jsonResponse({ error: err.message }, status);
  }
}
