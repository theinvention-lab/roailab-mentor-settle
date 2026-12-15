import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { notionToken } from "@/lib/notion-auth";
import { NotionSetupError, flatPage, queryAll } from "@/lib/notion";
import { allPrograms, toBudgetRow } from "@/lib/budget";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 노션 정산 리스트의 행 전체 (로그인한 담당자만). ?program=nest|gangnam|all
export async function GET(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  const token = notionToken();
  if (!token) return fail(400, "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 누르세요.");
  const PROGRAMS = await allPrograms();
  const want = new URL(request.url).searchParams.get("program") ?? "all";
  const keys = want === "all" ? Object.keys(PROGRAMS) : PROGRAMS[want] ? [want] : [];
  if (!keys.length) return fail(400, "알 수 없는 프로그램입니다");
  try {
    const out: Record<string, unknown[]> = {};
    const meta: Record<string, unknown> = {};
    await Promise.all(
      keys.map(async (k) => {
        const pages = await queryAll(PROGRAMS[k].ds, token);
        const all = pages.map((p) => toBudgetRow(flatPage(p), PROGRAMS[k]));
        const skip = (r: { name: string }) => (PROGRAMS[k].ignore ?? []).some((w) => r.name.includes(w));
        meta[k] = { total: pages.length, ignored: all.filter(skip).map((r) => ({ id: r.id, name: r.name })) };
        out[k] = all.filter((r) => !skip(r)).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
      })
    );
    return NextResponse.json({ rows: out, meta });
  } catch (e: any) {
    if (e instanceof NotionSetupError) return fail(502, e.message);
    return fail(502, String(e?.message ?? e).slice(0, 200));
  }
}
