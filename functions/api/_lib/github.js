const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToBytes(b64) {
  const clean = b64.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getRepoConfig(env) {
  const token = env.GITHUB_TOKEN;
  const owner = env.GITHUB_OWNER;
  const repo = env.GITHUB_REPO;
  const branch = env.GITHUB_BRANCH || "main";

  if (!token || !owner || !repo) {
    throw new Error("إعدادات GitHub غير مكتملة في متغيرات البيئة (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO).");
  }
  return { token, owner, repo, branch };
}

function githubHeaders(token, withJson = false) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "jawaha-lebne-admin",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (withJson) headers["Content-Type"] = "application/json";
  return headers;
}

export function getPublicRepoLabel(env) {
  if (!env.GITHUB_OWNER || !env.GITHUB_REPO) return "";
  return `${env.GITHUB_OWNER}/${env.GITHUB_REPO} (${env.GITHUB_BRANCH || "main"})`;
}

export async function readJsonFile(env, filePath) {
  const { token, owner, repo, branch } = getRepoConfig(env);
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`;
  const res = await fetch(url, { headers: githubHeaders(token) });

  if (!res.ok) {
    if (res.status === 401) throw new Error("توكن GitHub في السيرفر غير صالح أو منتهي الصلاحية.");
    if (res.status === 403) throw new Error("توكن GitHub لا يملك صلاحية كافية على الريبو.");
    if (res.status === 404) throw new Error(`الملف ${filePath} غير موجود في الريبو.`);
    throw new Error(`تعذر قراءة ${filePath} من GitHub (كود ${res.status}).`);
  }

  const data = await res.json();
  const text = decoder.decode(base64ToBytes(data.content));
  return { data: JSON.parse(text), sha: data.sha };
}

export async function writeJsonFile(env, filePath, jsonObj, sha, message) {
  const { token, owner, repo, branch } = getRepoConfig(env);
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
  const content = bytesToBase64(encoder.encode(JSON.stringify(jsonObj, null, 2)));

  const res = await fetch(url, {
    method: "PUT",
    headers: githubHeaders(token, true),
    body: JSON.stringify({
      message: message || `Update ${filePath}`,
      content,
      sha,
      branch,
    }),
  });

  if (!res.ok) {
    if (res.status === 409) {
      throw new Error("الملف تغيّر من مكان آخر بعد فتح اللوحة. حدّث الصفحة وحاول مرة أخرى.");
    }
    if (res.status === 401) throw new Error("توكن GitHub في السيرفر غير صالح أو منتهي الصلاحية.");
    if (res.status === 403) throw new Error("توكن GitHub لا يملك صلاحية كتابة على الريبو.");
    throw new Error(`تعذر حفظ ${filePath} (كود ${res.status}).`);
  }

  const data = await res.json();
  return data.content.sha;
}

export function isValidImagePath(imagePath) {
  if (typeof imagePath !== "string") return false;
  if (imagePath.includes("..") || imagePath.startsWith("/")) return false;
  return /^images\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+\.(jpe?g|png|webp)$/i.test(imagePath);
}

export async function writeImageFile(env, imagePath, base64Content, message) {
  if (!isValidImagePath(imagePath)) {
    throw new Error("مسار الصورة غير مسموح به.");
  }
  const { token, owner, repo, branch } = getRepoConfig(env);
  const getUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${imagePath}?ref=${encodeURIComponent(branch)}`;

  let existingSha = null;
  const checkRes = await fetch(getUrl, { headers: githubHeaders(token) });
  if (checkRes.ok) {
    const existing = await checkRes.json();
    existingSha = existing.sha;
  } else if (checkRes.status !== 404) {
    throw new Error(`تعذر التحقق من الصورة الحالية (كود ${checkRes.status}).`);
  }

  const putUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${imagePath}`;
  const body = {
    message: message || `Upload image: ${imagePath}`,
    content: base64Content,
    branch,
  };
  if (existingSha) body.sha = existingSha;

  const res = await fetch(putUrl, {
    method: "PUT",
    headers: githubHeaders(token, true),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    if (res.status === 409) throw new Error("صار تعارض أثناء رفع الصورة، حاول مرة أخرى.");
    if (res.status === 401) throw new Error("توكن GitHub غير صالح أو منتهي الصلاحية.");
    if (res.status === 403) throw new Error("توكن GitHub لا يملك صلاحية كتابة لرفع الصور.");
    throw new Error(`تعذر رفع الصورة (كود ${res.status}).`);
  }
}
