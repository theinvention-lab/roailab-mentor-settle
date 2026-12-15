import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { cleanRecipients, gmailConfigured, readConn, sendMail } from "@/lib/gmail";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const fail = (status: number, message: string, code = "tool_error") => NextResponse.json({ code, message }, { status });

// 사용자가 「바로 보내기」를 눌렀을 때만 호출된다. 보내는 사람은 연결한 본인 Gmail. body: { to, subject, body }
export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  if (!gmailConfigured()) return fail(503, "서버에 Gmail 연결 설정이 없습니다.", "config");
  const conn = readConn();
  if (!conn) return fail(400, "Gmail이 연결되어 있지 않습니다. 「Gmail 연결」을 먼저 눌러 주세요.", "not_connected");
  if (conn.email !== String(data.user.email).toLowerCase()) return fail(400, "다른 계정으로 연결된 Gmail입니다. 「Gmail 연결」을 다시 눌러 주세요.", "not_connected");
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const to = cleanRecipients(b.to);
  const subject = String(b.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  const body = String(b.body ?? "").slice(0, 20000);
  if (!to.length) return fail(400, "받는 사람 이메일 형식을 확인해 주세요.");
  if (!subject || !body.trim()) return fail(400, "제목과 본문이 비어 있습니다.");
  try {
    const id = await sendMail(conn, to, subject, body);
    return NextResponse.json({ ok: true, id, from: conn.email, to });
  } catch (e) {
    const code = (e as { code?: string })?.code === "expired" ? "not_connected" : "tool_error";
    return fail(502, String((e as Error)?.message ?? e).slice(0, 200), code);
  }
}
