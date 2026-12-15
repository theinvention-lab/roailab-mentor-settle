import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { LINK_DIR } from "@/lib/formlink";
import { DriveSetupError, archiveRootId, driveConfigured, findPath, listFolders, parsePath } from "@/lib/gdrive";

export const dynamic = "force-dynamic";

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 루트 아래 한 경로의 하위 폴더 이름을 돌려준다. 폴더 선택(토글) 화면이 쓴다. 없는 경로는 exists:false.
export async function GET(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  if (!driveConfigured()) return fail(503, "Drive 아카이브가 설정되지 않았습니다. 서버에 GOOGLE_SERVICE_ACCOUNT_JSON 과 ARCHIVE_ROOT_FOLDER_ID 를 넣고 다시 배포하세요.");
  const raw = new URL(request.url).searchParams.get("path") ?? "";
  try {
    const segs = raw.trim() ? parsePath(raw) : [];
    const id = segs.length ? await findPath(archiveRootId(), segs) : archiveRootId();
    if (!id) return NextResponse.json({ exists: false, children: [] });
    return NextResponse.json({ exists: true, children: (await listFolders(id)).filter((n) => n !== LINK_DIR) });
  } catch (e: any) {
    if (e instanceof DriveSetupError) return fail(502, e.message);
    return fail(502, String(e?.message ?? e).slice(0, 200));
  }
}
