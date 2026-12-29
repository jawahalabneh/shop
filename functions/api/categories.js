import { jsonResponse, requireAuth, validateSameOrigin } from "./_lib/auth.js";
import { readJsonFile, writeJsonFile } from "./_lib/github.js";

const FILE_PATH = "categories.json";

export async function onRequestGet({ request, env }) {
  const denied = await requireAuth(request, env);
  if (denied) return denied;

  try {
    const { data, sha } = await readJsonFile(env, FILE_PATH);
    return jsonResponse({ categories: data, sha });
  } catch (err) {
    return jsonResponse({ error: err.message }, 502);
  }
}

export async function onRequestPut({ request, env }) {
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

  if (!Array.isArray(body?.categories) || typeof body?.sha !== "string" || !body.sha) {
    return jsonResponse({ error: "بيانات الأقسام أو SHA غير مكتملة." }, 400);
  }

  try {
    const message = typeof body.message === "string" && body.message.trim()
      ? body.message.trim()
      : "تحديث الأقسام من لوحة التحكم";
    const newSha = await writeJsonFile(env, FILE_PATH, body.categories, body.sha, message);
    return jsonResponse({ sha: newSha });
  } catch (err) {
    const status = err.message.includes("تغيّر") ? 409 : 502;
    return jsonResponse({ error: err.message }, status);
  }
}
