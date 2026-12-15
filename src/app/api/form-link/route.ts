import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { APP_ORIGIN } from "@/lib/notion-auth";
import { DriveSetupError, cleanName, driveConfigured, parsePath } from "@/lib/gdrive";
import { buildCfg, createFormLink, defaultItems } from "@/lib/formlink";
import { ALL_DOCS } from "@/lib/docs";

export const dynamic = "force-dynamic";

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 라벨·받을 서류·Drive 경로를 서명해 담은 제출 폼 링크를 만든다. (로그인한 담당자만)
export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  if (!driveConfigured()) return fail(503, "Drive 아카이브가 설정되지 않았습니다. 서버에 GOOGLE_SERVICE_ACCOUNT_JSON 과 ARCHIVE_ROOT_FOLDER_ID 를 넣고 다시 배포하세요.");

  let body: any;
  try {
    body = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const label = cleanName(String(body?.label ?? ""), 40);
  if (!label) return fail(400, "라벨 이름이 비어 있습니다");
  try {
    const path = parsePath(String(body?.path ?? ""));
    let raw: unknown = body?.form?.items;
    if (!Array.isArray(raw)) {
      const docs = Array.isArray(body?.docs) ? ALL_DOCS.filter((d) => body.docs.includes(d)) : [];
      raw = defaultItems(docs, body?.fields ?? {});
    }
    const cfg = buildCfg(label, path, raw, body?.form?.title, body?.form?.lead);
    if (!cfg) return fail(400, "받을 질문이 없습니다. 입력 정보나 서류를 하나 이상 넣어 주세요");
    const id = await createFormLink(cfg);
    return NextResponse.json({ url: `${APP_ORIGIN}/f/${id}` });
  } catch (e: any) {
    if (e instanceof DriveSetupError) return fail(400, e.message);
    return fail(500, String(e?.message ?? e).slice(0, 200));
  }
}
