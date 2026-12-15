/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";

// 서비스 계정으로 Google Drive에 폴더를 만들고 파일을 올린다. 외부 의존성 없이 JWT(RS256)를 직접 서명한다.
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const SCOPE = "https://www.googleapis.com/auth/drive";

export class DriveSetupError extends Error {}

type SA = { client_email: string; private_key: string };

function loadServiceAccount(): SA {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) throw new DriveSetupError("서버에 GOOGLE_SERVICE_ACCOUNT_JSON 환경변수가 없습니다.");
  let text = raw;
  if (!raw.startsWith("{")) {
    try {
      text = Buffer.from(raw, "base64").toString("utf8");
    } catch {
      throw new DriveSetupError("GOOGLE_SERVICE_ACCOUNT_JSON 형식을 읽지 못했습니다. JSON 원문 또는 base64로 넣어 주세요.");
    }
  }
  try {
    const j = JSON.parse(text);
    if (!j.client_email || !j.private_key) throw new Error("missing");
    return { client_email: j.client_email, private_key: String(j.private_key).replace(/\\n/g, "\n") };
  } catch {
    throw new DriveSetupError("GOOGLE_SERVICE_ACCOUNT_JSON 에 client_email 또는 private_key 가 없습니다.");
  }
}

export function serviceAccountEmail(): string {
  try {
    return loadServiceAccount().client_email;
  } catch {
    return "";
  }
}

export function archiveRootId(): string {
  const id = process.env.ARCHIVE_ROOT_FOLDER_ID?.trim();
  if (!id) throw new DriveSetupError("서버에 ARCHIVE_ROOT_FOLDER_ID 환경변수가 없습니다.");
  return id;
}

export function driveConfigured(): boolean {
  return !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() && !!process.env.ARCHIVE_ROOT_FOLDER_ID?.trim();
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp - 60_000 > Date.now()) return cached.token;
  const sa = loadServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = crypto.createSign("RSA-SHA256").update(`${head}.${claim}`).sign(sa.private_key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(sig)}` }),
    cache: "no-store",
  });
  if (!res.ok) throw new DriveSetupError(`구글 인증에 실패했습니다 (${res.status}). 서비스 계정 키가 올바른지 확인하세요.`);
  const j = await res.json();
  cached = { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return cached.token;
}

async function api(url: string, init: RequestInit = {}): Promise<any> {
  const token = await accessToken();
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) }, cache: "no-store" });
  if (!res.ok) {
    let reason = "";
    try {
      reason = (await res.json())?.error?.message ?? "";
    } catch {
      /* ignore */
    }
    if (res.status === 404) throw new DriveSetupError("Drive 폴더를 찾지 못했습니다. 서비스 계정을 아카이브 루트 폴더에 편집자로 공유했는지 확인하세요.");
    if (res.status === 403) throw new DriveSetupError(`Drive 권한이 없습니다. 서비스 계정을 편집자(공유 드라이브는 콘텐츠 관리자)로 추가하세요. ${reason}`.trim());
    throw new Error(`Drive 호출 실패 (${res.status}) ${reason}`.trim());
  }
  return res.json();
}

const q = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
const COMMON = "supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives";

/** 폴더·파일 이름으로 쓸 수 없는 글자를 정리한다. */
export function cleanName(s: string, max = 120): string {
  const t = String(s ?? "")
    .replace(/[\\/\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, max)
    .trim();
  return t;
}

/** 「a/b/c」 → 정리된 세그먼트. 비었거나 너무 깊으면 오류. */
export function parsePath(path: string): string[] {
  const segs = String(path ?? "")
    .split("/")
    .map((x) => cleanName(x))
    .filter(Boolean);
  if (!segs.length) throw new DriveSetupError("폴더 경로를 입력하세요. 예: 4. 전문가 섭외비");
  if (segs.length > 8) throw new DriveSetupError("폴더 경로는 8단계까지만 허용합니다.");
  return segs;
}

export async function findChild(parentId: string, name: string, folderOnly: boolean): Promise<{ id: string; webViewLink?: string } | null> {
  const query = `name = ${q(name)} and ${q(parentId)} in parents and trashed = false${folderOnly ? " and mimeType = 'application/vnd.google-apps.folder'" : ""}`;
  const j = await api(`${DRIVE}/files?${COMMON}&fields=files(id,webViewLink)&pageSize=2&q=${encodeURIComponent(query)}`);
  return j.files?.[0] ?? null;
}

export async function findOrCreateFolder(parentId: string, name: string): Promise<{ id: string; webViewLink?: string; created: boolean }> {
  const hit = await findChild(parentId, name, true);
  if (hit) return { ...hit, created: false };
  const j = await api(`${DRIVE}/files?supportsAllDrives=true&fields=id,webViewLink`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
  });
  return { ...j, created: true };
}

/** 루트 아래 경로를 한 단계씩 찾고 없으면 만든다. 마지막 폴더와 새로 만든 단계 수를 돌려준다. */
export async function ensurePath(rootId: string, segments: string[]) {
  let parent = rootId;
  let last: { id: string; webViewLink?: string } = { id: rootId };
  let createdCount = 0;
  for (const seg of segments) {
    const f = await findOrCreateFolder(parent, seg);
    if (f.created) createdCount++;
    parent = f.id;
    last = f;
  }
  return { ...last, createdCount };
}

export async function fileExists(folderId: string, name: string): Promise<boolean> {
  return !!(await findChild(folderId, name, false));
}

export async function uploadFile(folderId: string, name: string, data: Buffer, mime: string) {
  const boundary = "archive" + crypto.randomBytes(8).toString("hex");
  const meta = JSON.stringify({ name, parents: [folderId] });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\ncontent-type: ${mime || "application/octet-stream"}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  return api(`${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink`, {
    method: "POST",
    headers: { "content-type": `multipart/related; boundary=${boundary}` },
    body,
  });
}

/** 폴더 안의 하위 폴더 이름 목록 (이름순, 최대 200개). */
export async function listFolders(parentId: string): Promise<string[]> {
  const query = `${q(parentId)} in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`;
  const j = await api(`${DRIVE}/files?${COMMON}&fields=files(id,name)&pageSize=200&orderBy=name&q=${encodeURIComponent(query)}`);
  return (j.files ?? []).map((f: any) => String(f.name));
}

/** 루트 아래 경로를 찾기만 한다(만들지 않음). 중간에 없으면 null. */
export async function findPath(rootId: string, segments: string[]): Promise<string | null> {
  let parent = rootId;
  for (const seg of segments) {
    const f = await findChild(parent, seg, true);
    if (!f) return null;
    parent = f.id;
  }
  return parent;
}

/** 이어올리기 세션을 만들고 업로드 주소를 돌려준다. 브라우저에는 주소를 직접 주지 않고 서버가 청크를 전달한다. */
export async function startResumable(folderId: string, name: string, mime: string, size: number): Promise<string> {
  const token = await accessToken();
  const res = await fetch(`${UPLOAD}/files?uploadType=resumable&supportsAllDrives=true&fields=id,webViewLink`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "content-type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": mime || "application/octet-stream",
      "X-Upload-Content-Length": String(size),
    },
    body: JSON.stringify({ name, parents: [folderId] }),
    cache: "no-store",
  });
  if (res.status === 403 || res.status === 404) throw new DriveSetupError("Drive 폴더에 쓸 권한이 없습니다. 서비스 계정 공유를 확인하세요.");
  const loc = res.headers.get("location");
  if (!res.ok || !loc) throw new Error(`Drive 업로드 세션을 만들지 못했습니다 (${res.status})`);
  return loc;
}

/** 이어올리기 세션에 청크 하나를 보낸다. 마지막 청크면 파일 ID를 돌려준다. */
export async function relayChunk(session: string, start: number, total: number, buf: Buffer): Promise<{ done: boolean; id?: string }> {
  const u = new URL(session);
  if (u.protocol !== "https:" || !/(^|\.)googleapis\.com$/i.test(u.hostname)) throw new Error("허용되지 않은 업로드 주소");
  const end = start + buf.length - 1;
  const res = await fetch(session, {
    method: "PUT",
    headers: { "content-length": String(buf.length), "content-range": `bytes ${start}-${end}/${total}` },
    body: new Uint8Array(buf),
    redirect: "manual",
    cache: "no-store",
  });
  if (res.status === 308) return { done: false };
  if (res.ok) {
    const j = await res.json();
    return { done: true, id: String(j.id) };
  }
  throw new Error(`Drive 업로드 실패 (${res.status})`);
}

export async function fileMeta(id: string): Promise<{ id: string; name: string; parents?: string[]; webViewLink?: string; size?: string }> {
  return api(`${DRIVE}/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,name,parents,webViewLink,size`);
}

/** 파일 내용을 텍스트로 읽는다. */
export async function readText(id: string): Promise<string> {
  const token = await accessToken();
  const res = await fetch(`${DRIVE}/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Drive 읽기 실패 (${res.status})`);
  return res.text();
}

export type DriveEntry = { id: string; name: string; isFolder: boolean; webViewLink?: string; createdTime?: string };

/** 폴더 바로 아래 항목(폴더·파일)을 모두 돌려준다. 최대 200개. */
export async function listEntries(parentId: string): Promise<DriveEntry[]> {
  const query = `${q(parentId)} in parents and trashed = false`;
  const j = await api(`${DRIVE}/files?${COMMON}&fields=files(id,name,mimeType,webViewLink,createdTime)&pageSize=200&orderBy=name&q=${encodeURIComponent(query)}`);
  return (j.files ?? []).map((f: any) => ({
    id: String(f.id),
    name: String(f.name),
    isFolder: f.mimeType === "application/vnd.google-apps.folder",
    webViewLink: f.webViewLink,
    createdTime: f.createdTime,
  }));
}

/** 기존 파일의 내용을 통째로 바꾼다. */
export async function updateFile(id: string, data: Buffer, mime: string) {
  return api(`${UPLOAD}/files/${encodeURIComponent(id)}?uploadType=media&supportsAllDrives=true&fields=id`, {
    method: "PATCH",
    headers: { "content-type": mime || "application/octet-stream" },
    body: new Uint8Array(data),
  });
}
