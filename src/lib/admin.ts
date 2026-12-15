/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";

// 관리자: 기본 business@roailab.com + 환경변수 ADMIN_EMAILS(쉼표 구분)에 적은 계정
const DEFAULT_ADMINS = ["business@roailab.com"];
export const ADMIN_EMAILS = Array.from(
  new Set([...DEFAULT_ADMINS, ...(process.env.ADMIN_EMAILS ?? "").split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean))
);

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

/** 로그인한 관리자의 이메일. 관리자가 아니면 null. */
export async function adminEmail(): Promise<string | null> {
  const { data } = await createClient().auth.getUser();
  const e = data.user?.email;
  return data.user && isAllowedEmail(e) && isAdminEmail(e) ? String(e) : null;
}

export type Member = { id: string; email: string; createdAt: string; lastSignInAt: string; confirmed: boolean; banned: boolean; allowedDomain: boolean };

/** Supabase 가입자 목록. 서버 전용 키(SUPABASE_SERVICE_ROLE_KEY)가 없으면 configured:false */
export async function listMembers(): Promise<{ configured: boolean; members: Member[]; error?: string }> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !base) return { configured: false, members: [] };
  const out: Member[] = [];
  try {
    for (let page = 1; page <= 10; page++) {
      const r = await fetch(`${base}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" });
      if (!r.ok) return { configured: true, members: out, error: `회원 목록을 읽지 못했습니다 (${r.status})` };
      const j = await r.json();
      const list: any[] = Array.isArray(j?.users) ? j.users : [];
      for (const u of list)
        out.push({
          id: String(u.id),
          email: String(u.email ?? ""),
          createdAt: String(u.created_at ?? ""),
          lastSignInAt: String(u.last_sign_in_at ?? ""),
          confirmed: !!u.email_confirmed_at,
          banned: !!u.banned_until && new Date(u.banned_until).getTime() > Date.now(),
          allowedDomain: isAllowedEmail(u.email),
        });
      if (list.length < 200) break;
    }
  } catch (e) {
    return { configured: true, members: out, error: String((e as Error)?.message ?? e).slice(0, 160) };
  }
  out.sort((a, b) => (b.lastSignInAt || "").localeCompare(a.lastSignInAt || ""));
  return { configured: true, members: out };
}
