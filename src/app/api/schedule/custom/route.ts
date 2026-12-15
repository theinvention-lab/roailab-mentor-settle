import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { cleanName } from "@/lib/gdrive";
import { codeOf, hideRec, newCustomCode, saveRec, urlFor, validCode } from "@/lib/sched";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const fail = (status: number, message: string) => NextResponse.json({ message }, { status });
async function authed() {
  const { data } = await createClient().auth.getUser();
  return !!data.user && isAllowedEmail(data.user.email);
}

// 멘토 검색과 상관없이 직접 일정 링크를 추가한다. body: { prog, title }
export async function POST(request: Request) {
  if (!(await authed())) return fail(401, "로그인이 필요합니다");
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const prog = cleanName(String(b.prog ?? ""), 60), title = cleanName(String(b.title ?? ""), 80);
  if (!prog || !title) return fail(400, "일정 이름을 입력해 주세요 (예: 홍길동 멘토 · 김멘티 면담)");
  try {
    const code = newCustomCode();
    await saveRec({ v: 1, code, custom: true, prog, name: title, org: "", avail: { mentor: [], mentee: [] }, email: {}, updatedAt: "" });
    return NextResponse.json({ code, url: urlFor(code), name: title });
  } catch (e) {
    return fail(502, String((e as Error)?.message ?? e).slice(0, 200));
  }
}

// 일정(직접 추가한 것과 멘토 일정 모두)을 목록에서 뺀다 (링크는 닫힌다). body: { code, prog, name, org }
export async function DELETE(request: Request) {
  if (!(await authed())) return fail(401, "로그인이 필요합니다");
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const code = String(b.code ?? "");
  const w = { p: cleanName(String(b.prog ?? ""), 60), n: cleanName(String(b.name ?? ""), 80), o: cleanName(String(b.org ?? ""), 120) };
  const custom = code.startsWith("c-");
  if (!validCode(code) || !w.p || !w.n) return fail(400, "잘못된 요청입니다");
  if (!custom && codeOf(w) !== code) return fail(400, "일정 정보가 맞지 않습니다");
  try {
    await hideRec(code, w, custom);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(502, String((e as Error)?.message ?? e).slice(0, 200));
  }
}
