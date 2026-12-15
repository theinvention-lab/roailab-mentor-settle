import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { notionToken } from "@/lib/notion-auth";
import { NotionSetupError, pageDocs } from "@/lib/notion";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 내역 페이지 안의 「증빙자료」 DB(서류별 진행여부 체크)를 읽는다. body: { ids: string[] } (한 번에 최대 12개)
export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  const token = notionToken();
  if (!token) return fail(400, "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 누르세요.");
  let b: any;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const ids: string[] = (Array.isArray(b?.ids) ? b.ids : []).map(String).filter((x: string) => /^[0-9a-f-]{32,40}$/i.test(x)).slice(0, 12);
  if (!ids.length) return fail(400, "잘못된 요청입니다");
  const ttl = b?.fresh ? 5_000 : 60_000;
  try {
    const out: Record<string, unknown> = {};
    let next = 0;
    // 노션 호출 한도(초당 약 3회)를 넘지 않도록 3개씩만 동시에 읽는다.
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (next < ids.length) {
          const id = ids[next++];
          out[id] = await pageDocs(id, token, ttl);
        }
      })
    );
    return NextResponse.json({ docs: out });
  } catch (e: any) {
    if (e instanceof NotionSetupError) return fail(502, e.message);
    return fail(502, String(e?.message ?? e).slice(0, 200));
  }
}
