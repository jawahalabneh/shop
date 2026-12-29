import {
  createSessionCookie,
  jsonResponse,
  timingSafeEqual,
  validateSameOrigin,
} from "./_lib/auth.js";

export async function onRequestPost({ request, env }) {
  if (!validateSameOrigin(request)) {
    return jsonResponse({ error: "طلب غير مسموح (Origin mismatch)." }, 403);
  }

  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) {
    return jsonResponse(
      { error: "إعدادات الأمان (ADMIN_PASSWORD / SESSION_SECRET) غير مضبوطة على السيرفر." },
      500
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "صيغة الطلب غير صالحة." }, 400);
  }

  const password = typeof body?.password === "string" ? body.password : "";
  if (!password) {
    return jsonResponse({ error: "يرجى إدخال كلمة المرور." }, 400);
  }

  const ok = await timingSafeEqual(password, env.ADMIN_PASSWORD);
  if (!ok) {
    return jsonResponse({ error: "كلمة المرور غير صحيحة." }, 401);
  }

  const cookie = await createSessionCookie(request, env);
  return jsonResponse({ ok: true }, 200, { "Set-Cookie": cookie });
}
