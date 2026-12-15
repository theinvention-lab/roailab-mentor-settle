import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { notionToken } from "@/lib/notion-auth";
import { listPrograms } from "@/lib/programs";
import { NotionSetupError, flatPage, payRow, queryAll } from "@/lib/notion";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 보드가 부르는 호출만 허용한다. (임의의 시트/DB 조회 금지)
const SHEETS = new Set([
  "1UKYl7FuUeE8WSdYR49j8N8KKUPEAIOqNjg5aLRR51-Q", // 멘토풀
  "1--_XsJAyvKXDbb_iwH_dYhRZyAWyQntPpU0XLFj4Mm8", // 프로그램별 멘토링 횟수 종합
]);
const SUB_DS = "5c535368-99ab-47bf-a9b0-77452bcdc34d";
const BOARD: Record<string, { t: string; dt: string }> = {
  "3814e5df-7ee1-8130-b4e1-000b6eafdcf1": { t: "내역", dt: "이체 예정일자" }, // NEST
  "3814e5df-7ee1-8143-81c9-000b3056f76e": { t: "세부내역", dt: "이체 예정 일자" }, // 강남구청
};

const fail = (status: number, code: string, message: string, retryable = false) =>
  NextResponse.json({ code, message, retryable }, { status });

export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "tool_error", "로그인이 필요합니다");

  let body: any;
  try {
    body = await request.json();
  } catch {
    return fail(400, "tool_error", "잘못된 요청입니다");
  }
  const { server, tool, input } = body ?? {};

  try {
    if (server === "Google Drive" && tool === "download_file_content") {
      const id = String(input?.fileId ?? "");
      const extra = new Set((await listPrograms().catch(() => [])).map((p) => p.sheetId));
      if (!SHEETS.has(id) && !extra.has(id)) return fail(403, "blocked_by_policy", "허용되지 않은 시트입니다");
      const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, { redirect: "follow", cache: "no-store" });
      const ct = r.headers.get("content-type") ?? "";
      if (!r.ok || ct.includes("text/html"))
        return fail(502, "tool_error", `구글 시트를 읽지 못했습니다 (${r.status}). 시트가 「링크가 있는 모든 사용자」로 공유돼 있는지 확인하세요.`);
      const buf = Buffer.from(await r.arrayBuffer());
      return NextResponse.json({ payload: { content: buf.toString("base64") } });
    }

    if (server === "Notion" && tool === "notion-query-data-sources") {
      const token = notionToken();
      if (!token) return fail(400, "tool_error", "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 누르세요.");
      const urls: string[] = input?.data?.data_source_urls ?? [];
      const ds = String(urls[0] ?? "").replace("collection://", "");

      if (ds === SUB_DS) {
        const pages = await queryAll(ds, token, { sorts: [{ timestamp: "created_time", direction: "descending" }] }, 1);
        return NextResponse.json({ payload: { results: pages.slice(0, 100).map(flatPage) } });
      }
      const cfg = BOARD[ds];
      if (cfg) {
        const pages = await queryAll(ds, token);
        const rows = pages.map((p) => payRow(p, cfg.t, cfg.dt));
        rows.sort((a, b) => (a.dt || "9999").localeCompare(b.dt || "9999"));
        return NextResponse.json({ payload: { results: rows } });
      }
      return fail(403, "blocked_by_policy", "허용되지 않은 DB입니다");
    }
    return fail(400, "tool_error", "지원하지 않는 호출입니다");
  } catch (e: any) {
    if (e instanceof NotionSetupError) return fail(502, "tool_error", e.message);
    return fail(502, "upstream_error", String(e?.message ?? e).slice(0, 200), true);
  }
}
