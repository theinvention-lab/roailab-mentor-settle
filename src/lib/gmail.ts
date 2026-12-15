import crypto from "crypto";
import { cookies } from "next/headers";
import { APP_ORIGIN } from "@/lib/notion-auth";

// Gmail 연결: 사용자가 구글 로그인에서 「메일 보내기」만 허락한다. 허락 키(refresh token)는 암호화해 이 사용자의 쿠키에만 둔다.
export const GMAIL_COOKIE = "gmail_conn";
export const GMAIL_STATE_COOKIE = "gmail_state";
export const GMAIL_SCOPE = "openid email https://www.googleapis.com/auth/gmail.send";

export const gmailRedirectUri = () => process.env.GMAIL_REDIRECT_URI?.trim() || `${APP_ORIGIN}/api/gmail/callback`;
export const gmailClient = () => ({ id: process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "", secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? "" });
export const gmailConfigured = () => !!gmailClient().id && !!gmailClient().secret;

function key(): Buffer {
  const s = process.env.FORM_LINK_SECRET?.trim() || process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!s) throw new Error("암호화 키가 없습니다");
  return crypto.createHash("sha256").update("gmail-conn:" + s).digest();
}
export function seal(obj: unknown): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}
export function unseal<T>(s: string | undefined): T | null {
  try {
    if (!s) return null;
    const b = Buffer.from(s, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
  } catch {
    return null;
  }
}

export type GmailConn = { rt: string; email: string };
export const readConn = () => unseal<GmailConn>(cookies().get(GMAIL_COOKIE)?.value);

async function accessToken(rt: string): Promise<string> {
  const { id, secret } = gmailClient();
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: rt, grant_type: "refresh_token" }),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    const e = new Error(j.error === "invalid_grant" ? "Gmail 연결이 만료되었습니다. 「Gmail 연결」을 다시 눌러 주세요." : `Gmail 인증에 실패했습니다 (${r.status})`);
    (e as Error & { code?: string }).code = j.error === "invalid_grant" ? "expired" : "auth";
    throw e;
  }
  return j.access_token as string;
}

const EMAIL = /^[^\s@<>(),;"']+@[^\s@<>(),;"']+\.[^\s@<>(),;"']+$/;
export function cleanRecipients(to: unknown): string[] {
  return String(to ?? "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean).filter((x) => EMAIL.test(x)).slice(0, 5);
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
export function buildRaw(to: string[], subject: string, body: string): string {
  const wrap = (s: string) => s.replace(/(.{76})/g, "$1\r\n");
  const mime = [
    `To: ${to.join(", ")}`,
    `Subject: =?UTF-8?B?${b64(subject)}?=`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(body.replace(/\r?\n/g, "\r\n"))),
  ].join("\r\n");
  return Buffer.from(mime, "utf8").toString("base64url");
}

export async function sendMail(conn: GmailConn, to: string[], subject: string, body: string): Promise<string> {
  const at = await accessToken(conn.rt);
  const r = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${at}`, "content-type": "application/json" },
    body: JSON.stringify({ raw: buildRaw(to, subject, body) }),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Gmail 발송 실패 (${r.status}) ${String(j?.error?.message ?? "").slice(0, 120)}`);
  return String(j.id ?? "");
}
