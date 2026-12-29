import { jsonResponse, verifySession } from "./_lib/auth.js";
import { getPublicRepoLabel } from "./_lib/github.js";

export async function onRequestGet({ request, env }) {
  const authenticated = await verifySession(request, env);
  if (!authenticated) {
    return jsonResponse({ authenticated: false }, 200);
  }
  return jsonResponse({
    authenticated: true,
    repo: getPublicRepoLabel(env),
  });
}
