import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { notionToken } from "@/lib/notion-auth";
import { allPrograms } from "@/lib/budget";
import { listPrograms } from "@/lib/programs";
import { runChecks } from "@/lib/progcheck";
import { driveConfigured } from "@/lib/gdrive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 프로그램 연결 점검: { id }
export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  const token = notionToken();
  if (!token) return fail(400, "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 먼저 누르세요.");
  let id = "";
  try {
    id = String((await request.json())?.id ?? "");
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  try {
    const cfg = (await allPrograms())[id];
    if (!cfg) return fail(400, "알 수 없는 프로그램입니다");
    const prog = driveConfigured() ? (await listPrograms()).find((p) => p.id === id) : undefined;
    return NextResponse.json({ name: cfg.name, items: await runChecks(cfg, prog, token) });
  } catch (e) {
    return fail(502, String((e as Error)?.message ?? e).slice(0, 200));
  }
}
