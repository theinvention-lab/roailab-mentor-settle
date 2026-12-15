/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { notionToken } from "@/lib/notion-auth";
import { NotionSetupError } from "@/lib/notion";
import { DriveSetupError, archiveRootId, cleanName, driveConfigured, ensurePath, fileExists, parsePath, uploadFile } from "@/lib/gdrive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 멘토 서류 제출 DB의 제출 건만 아카이빙할 수 있다. (mcp 라우트의 SUB_DS와 같은 값)
const SUB_DS = "5c535368-99ab-47bf-a9b0-77452bcdc34d";
const MAX_FILE = 25 * 1024 * 1024;
const MAX_FILES = 20;
const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
// 노션이 직접 호스팅하는 파일의 서명된 주소만 내려받는다. (임의 주소 요청 방지)
const FILE_HOSTS = [/\.amazonaws\.com$/i, /\.notion\.so$/i, /\.notion-static\.com$/i];

const fail = (status: number, code: string, message: string) => NextResponse.json({ code, message }, { status });
const norm = (s: string) => s.replace(/-/g, "").toLowerCase();

export async function GET() {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "tool_error", "로그인이 필요합니다");
  return NextResponse.json({ configured: driveConfigured() });
}

export async function POST(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "tool_error", "로그인이 필요합니다");

  let body: any;
  try {
    body = await request.json();
  } catch {
    return fail(400, "tool_error", "잘못된 요청입니다");
  }
  const pageId = String(body?.id ?? "");
  if (!UUID.test(pageId)) return fail(400, "tool_error", "제출 건 ID가 올바르지 않습니다");
  if (!driveConfigured()) return fail(503, "drive_setup", "Drive 아카이브가 설정되지 않았습니다. 서버에 GOOGLE_SERVICE_ACCOUNT_JSON 과 ARCHIVE_ROOT_FOLDER_ID 를 넣고 다시 배포하세요.");
  const token = notionToken();
  if (!token) return fail(400, "tool_error", "노션이 연결되지 않았습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 누르세요.");

  try {
    const segments = parsePath(String(body?.path ?? ""));

    const pr = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": "2025-09-03" },
      cache: "no-store",
    });
    if (pr.status === 401) throw new NotionSetupError("노션 연결이 만료되었습니다. 「노션 연결」을 다시 눌러 주세요.");
    if (!pr.ok) return fail(404, "tool_error", "제출 건을 노션에서 찾지 못했습니다");
    const page = await pr.json();
    const parentDs = norm(String(page?.parent?.data_source_id ?? ""));
    if (parentDs !== norm(SUB_DS)) return fail(403, "blocked_by_policy", "멘토 서류 제출 DB의 건만 아카이빙할 수 있습니다");

    const props = page.properties ?? {};
    const titleOf = (p: any) => (Array.isArray(p?.title) ? p.title : Array.isArray(p?.rich_text) ? p.rich_text : []).map((t: any) => t?.plain_text ?? "").join("");
    const person = cleanName(String(body?.person ?? "") || titleOf(props["제출자 성명"]));
    if (!person) return fail(400, "tool_error", "인별 폴더 이름(제출자 성명)이 비어 있습니다");

    // 파일 속성에서 노션 호스팅 파일만 모은다. 파일명 앞에 서류 종류(속성 이름)를 붙인다.
    const files: { name: string; url: string }[] = [];
    for (const [prop, v] of Object.entries<any>(props)) {
      if (v?.type !== "files") continue;
      for (const f of v.files ?? []) {
        const url = f?.type === "file" ? f.file?.url : "";
        if (!url) continue;
        files.push({ name: cleanName(`${prop}_${f.name ?? "파일"}`, 180) || cleanName(prop), url });
      }
    }
    if (!files.length) return fail(422, "tool_error", "이 제출 건에는 아카이빙할 첨부 파일이 없습니다");
    if (files.length > MAX_FILES) return fail(422, "tool_error", `첨부 파일이 ${MAX_FILES}개를 넘습니다`);

    const root = archiveRootId();
    const base = await ensurePath(root, segments);
    const folder = await ensurePath(base.id, [person]);

    const uploaded: string[] = [];
    const skipped: string[] = [];
    const failed: { name: string; reason: string }[] = [];
    for (const f of files) {
      try {
        const u = new URL(f.url);
        if (u.protocol !== "https:" || !FILE_HOSTS.some((re) => re.test(u.hostname))) throw new Error("허용되지 않은 파일 주소");
        if (await fileExists(folder.id, f.name)) {
          skipped.push(f.name);
          continue;
        }
        const r = await fetch(f.url, { cache: "no-store" });
        if (!r.ok) throw new Error(`노션 파일을 내려받지 못함 (${r.status})`);
        const len = Number(r.headers.get("content-length") ?? 0);
        if (len > MAX_FILE) throw new Error("25MB를 넘는 파일");
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > MAX_FILE) throw new Error("25MB를 넘는 파일");
        await uploadFile(folder.id, f.name, buf, r.headers.get("content-type") ?? "");
        uploaded.push(f.name);
      } catch (e: any) {
        if (e instanceof DriveSetupError) throw e;
        failed.push({ name: f.name, reason: String(e?.message ?? e).slice(0, 120) });
      }
    }

    return NextResponse.json({
      folderUrl: folder.webViewLink ?? null,
      path: [...segments, person].join(" / "),
      createdFolders: base.createdCount + folder.createdCount,
      uploaded,
      skipped,
      failed,
    });
  } catch (e: any) {
    if (e instanceof DriveSetupError || e instanceof NotionSetupError) return fail(502, "tool_error", e.message);
    return fail(502, "upstream_error", String(e?.message ?? e).slice(0, 200));
  }
}
