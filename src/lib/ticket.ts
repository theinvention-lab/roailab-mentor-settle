import crypto from "crypto";

// 폼 링크와 업로드 진행표(티켓)에 쓰는 서명 토큰. 서버만 만들 수 있고, 내용이 바뀌면 검증에 실패한다.
// 서명 키: FORM_LINK_SECRET 이 있으면 그것, 없으면 서비스 계정 키 원문에서 파생한다.
function key(): Buffer {
  const s = process.env.FORM_LINK_SECRET?.trim();
  if (s) return Buffer.from(s);
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) throw new Error("서명 키가 없습니다 (GOOGLE_SERVICE_ACCOUNT_JSON 또는 FORM_LINK_SECRET)");
  return crypto.createHash("sha256").update("mentor-form:" + raw).digest();
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64url = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export function signToken(payload: Record<string, unknown>): string {
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(crypto.createHmac("sha256", key()).update(body).digest());
  return `${body}.${sig}`;
}

/** 서명과 만료를 확인하고, type이 맞으면 내용을 돌려준다. 아니면 null. */
export function verifyToken<T = any>(token: string, typ: string): T | null {
  try {
    const [body, sig] = String(token ?? "").split(".");
    if (!body || !sig) return null;
    const want = crypto.createHmac("sha256", key()).update(body).digest();
    const got = fromB64url(sig);
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
    const p = JSON.parse(fromB64url(body).toString("utf8"));
    if (p?.typ !== typ) return null;
    if (typeof p.exp === "number" && p.exp < Date.now()) return null;
    return p as T;
  } catch {
    return null;
  }
}

/** 서명 키로 만든 짧은 16진수 코드(고정 링크용). 같은 입력이면 항상 같은 값. */
export function macCode(s: string, len = 12): string {
  return crypto.createHmac("sha256", key()).update(s).digest("hex").slice(0, len);
}
