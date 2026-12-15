import { NextResponse } from "next/server";
import { adminEmail } from "@/lib/admin";
import { notionToken } from "@/lib/notion-auth";
import { NotionSetupError, resolveBudgetDb } from "@/lib/notion";
import { DriveSetupError, driveConfigured } from "@/lib/gdrive";
import { BUILTIN } from "@/lib/budget";
import { archivePathOf, driveFolderId, listPrograms, removeProgram, setOverride, sheetIdFromUrl, updateProgram } from "@/lib/programs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 프로그램 수정(링크): { id, notionUrl?, driveUrl?, sheetUrl? }  이름은 바꾸지 않는다(각 브라우저 설정이 이름에 묶여 있음).
export async function PATCH(request: Request) {
  if (!(await adminEmail())) return fail(403, "관리자만 할 수 있습니다");
  if (!driveConfigured()) return fail(503, "Drive 아카이브가 설정되지 않았습니다.");
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const id = String(b?.id ?? "");
  // 기본 프로그램(NEST·강남구청·청진기): 노션 예산시트 연결만 바꿀 수 있다. reset:true 면 코드에 등록된 기본값으로 되돌린다.
  if (BUILTIN[id]) {
    try {
      if (b.reset === true) {
        await setOverride(id, null);
        return NextResponse.json({ ok: true, changed: true });
      }
      const nu = String(b.notionUrl ?? "").trim();
      if (!nu) return fail(400, "노션 예산시트 링크를 입력해 주세요.");
      const token = notionToken();
      if (!token) return fail(400, "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 먼저 누르세요.");
      const db = await resolveBudgetDb(nu, token);
      await setOverride(id, { notionUrl: nu, ds: db.ds, titleProp: db.title, dateProp: db.date, catProp: db.cat });
      return NextResponse.json({ ok: true, changed: true });
    } catch (e) {
      if (e instanceof NotionSetupError || e instanceof DriveSetupError) return fail(400, e.message);
      return fail(400, String((e as Error)?.message ?? e).slice(0, 200));
    }
  }
  const cur = (await listPrograms()).find((p) => p.id === id);
  if (!cur) return fail(404, "없는 프로그램입니다");
  try {
    const patch: Record<string, string> = {};
    const nu = String(b.notionUrl ?? "").trim();
    if (nu && nu !== cur.notionUrl) {
      const token = notionToken();
      if (!token) return fail(400, "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 먼저 누르세요.");
      const db = await resolveBudgetDb(nu, token);
      Object.assign(patch, { notionUrl: nu, ds: db.ds, titleProp: db.title, dateProp: db.date, catProp: db.cat });
    }
    const du = String(b.driveUrl ?? "").trim();
    if (du && du !== cur.driveUrl) {
      const fid = driveFolderId(du);
      if (!fid) return fail(400, "구글 드라이브 폴더 링크를 확인해 주세요. (…/folders/… 형식)");
      Object.assign(patch, { driveUrl: du, archivePath: await archivePathOf(fid) });
    }
    const su = String(b.sheetUrl ?? "").trim();
    if (su && su !== cur.sheetUrl) {
      const sid = sheetIdFromUrl(su);
      if (!sid) return fail(400, "집계 스프레드시트 주소를 확인해 주세요. (…/spreadsheets/d/… 형식)");
      Object.assign(patch, { sheetUrl: su, sheetId: sid });
    }
    if (!Object.keys(patch).length) return NextResponse.json({ ok: true, changed: false });
    await updateProgram(id, patch);
    return NextResponse.json({ ok: true, changed: true });
  } catch (e) {
    if (e instanceof NotionSetupError || e instanceof DriveSetupError) return fail(400, e.message);
    return fail(400, String((e as Error)?.message ?? e).slice(0, 200));
  }
}

// 프로그램 삭제: ?id=
export async function DELETE(request: Request) {
  if (!(await adminEmail())) return fail(403, "관리자만 할 수 있습니다");
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^p[0-9a-f]{8}$/.test(id)) return fail(400, "잘못된 요청입니다");
  return (await removeProgram(id)) ? NextResponse.json({ ok: true }) : fail(404, "없는 프로그램입니다");
}
