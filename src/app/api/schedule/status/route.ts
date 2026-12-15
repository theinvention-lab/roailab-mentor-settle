import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { gmailConfigured, readConn } from "@/lib/gmail";
import { listStates, loadSender, saveSender, type Who } from "@/lib/sched";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ message }, { status });

// 일정 조율 탭: 멘토별 고정 링크와 진행 상태. body: { prog, mentors: [{name, org}] }
// 로그인한 사용자가 Gmail을 연결해 두었다면, 그 계정을 확정 메일 발송 계정으로 저장한다.
export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const prog = String(b.prog ?? "").trim().slice(0, 60);
  const list = (Array.isArray(b.mentors) ? b.mentors : []).slice(0, 150).map((m: any) => ({ p: prog, n: String(m?.name ?? "").trim().slice(0, 80), o: String(m?.org ?? "").trim().slice(0, 120) })).filter((w: Who) => w.p && w.n);
  try {
    let from = "";
    const conn = gmailConfigured() ? readConn() : null;
    if (conn && conn.email === String(data.user.email).toLowerCase()) {
      const cur = await loadSender().catch(() => null);
      if (!cur || cur.rt !== conn.rt) await saveSender(conn);
      from = conn.email;
    } else {
      from = (await loadSender().catch(() => null))?.email ?? "";
    }
    const rows = await listStates(list, prog);
    return NextResponse.json({ mail: { ready: !!from, from }, rows: rows.map((r) => ({ code: r.code, custom: r.custom, name: r.name, org: r.org, url: r.url, state: r.state, slot: r.slot ?? "", mail: r.mail ?? null, email: r.email ?? {} })) });
  } catch (e) {
    return fail(502, String((e as Error)?.message ?? e).slice(0, 200));
  }
}
