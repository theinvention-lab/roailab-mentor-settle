/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { notionToken } from "@/lib/notion-auth";
import { NotionSetupError, resolveBudgetDb } from "@/lib/notion";
import { DriveSetupError, cleanName, driveConfigured } from "@/lib/gdrive";
import { addProgram, archivePathOf, driveFolderId, listPrograms, removeProgram, sheetIdFromUrl } from "@/lib/programs";
import { BUILTIN } from "@/lib/budget";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

async function who() {
  const { data } = await createClient().auth.getUser();
  return data.user && isAllowedEmail(data.user.email) ? String(data.user.email) : null;
}

const pub = (p: any) => ({ id: p.id, name: p.name, notionUrl: p.notionUrl, driveUrl: p.driveUrl, archivePath: p.archivePath, sheetUrl: p.sheetUrl, sheetId: p.sheetId });

// 화면에서 추가한 프로그램 목록
export async function GET() {
  if (!(await who())) return fail(401, "로그인이 필요합니다");
  if (!driveConfigured()) return NextResponse.json({ programs: [] });
  return NextResponse.json({ programs: (await listPrograms()).map(pub) });
}

// 새 프로그램 추가: { name, notionUrl, driveUrl, sheetUrl }
export async function POST(request: Request) {
  const email = await who();
  if (!email) return fail(401, "로그인이 필요합니다");
  if (!driveConfigured()) return fail(503, "Drive 아카이브가 설정되지 않았습니다.");
  const token = notionToken();
  if (!token) return fail(400, "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 먼저 누르세요.");
  let b: any;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const name = cleanName(String(b?.name ?? ""), 20);
  if (!name) return fail(400, "프로그램 이름을 입력하세요.");
  const reserved = new Set(["청진기", ...Object.values(BUILTIN).map((x) => x.name)]);
  const exist = await listPrograms();
  if (reserved.has(name) || exist.some((p) => p.name === name)) return fail(400, "같은 이름의 프로그램이 이미 있습니다.");
  const folderId = driveFolderId(String(b?.driveUrl ?? ""));
  if (!folderId) return fail(400, "구글 드라이브 폴더 링크를 확인해 주세요. (…/folders/… 형식)");
  const sheetId = sheetIdFromUrl(String(b?.sheetUrl ?? ""));
  if (!sheetId) return fail(400, "멘토링 횟수 집계 스프레드시트 주소를 확인해 주세요. (…/spreadsheets/d/… 형식)");
  try {
    const db = await resolveBudgetDb(String(b?.notionUrl ?? ""), token);
    const archivePath = await archivePathOf(folderId);
    const p = await addProgram({
      name,
      notionUrl: String(b.notionUrl).trim(),
      ds: db.ds,
      titleProp: db.title,
      dateProp: db.date,
      catProp: db.cat,
      driveUrl: String(b.driveUrl).trim(),
      archivePath,
      sheetUrl: String(b.sheetUrl).trim(),
      sheetId,
      createdBy: email,
    });
    return NextResponse.json({ program: pub(p), notionDb: db.name });
  } catch (e: any) {
    if (e instanceof NotionSetupError || e instanceof DriveSetupError) return fail(400, e.message);
    return fail(400, String(e?.message ?? e).slice(0, 200));
  }
}

// 잘못 추가한 프로그램 삭제: ?id=
export async function DELETE(request: Request) {
  if (!(await who())) return fail(401, "로그인이 필요합니다");
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^p[0-9a-f]{8}$/.test(id)) return fail(400, "잘못된 요청입니다");
  return (await removeProgram(id)) ? NextResponse.json({ ok: true }) : fail(404, "없는 프로그램입니다");
}
