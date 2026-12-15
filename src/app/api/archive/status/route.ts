import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { DriveSetupError, archiveRootId, driveConfigured, findPath, listEntries, parsePath } from "@/lib/gdrive";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

// 라벨 폴더 아래 인별 폴더를 읽어 누가 어떤 서류를 냈는지 돌려준다. 파일명은 「서류종류_원본이름」 형식이다.
export async function GET(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return fail(401, "로그인이 필요합니다");
  if (!driveConfigured()) return fail(503, "Drive 아카이브가 설정되지 않았습니다.");
  const raw = new URL(request.url).searchParams.get("path") ?? "";
  try {
    const segs = parsePath(raw);
    const id = await findPath(archiveRootId(), segs);
    if (!id) return NextResponse.json({ exists: false, people: [] });
    const folders = (await listEntries(id)).filter((e) => e.isFolder).slice(0, 200);
    const people = await Promise.all(
      folders.map(async (f) => {
        const files = (await listEntries(f.id)).filter((e) => !e.isFolder && !e.name.startsWith("제출정보"));
        const docs = Array.from(new Set(files.map((x) => (x.name.includes("_") ? x.name.slice(0, x.name.indexOf("_")) : x.name))));
        const at = files.map((x) => x.createdTime ?? "").sort().pop() ?? "";
        return { name: f.name, url: f.webViewLink ?? "", files: files.length, docs, at };
      }),
    );
    return NextResponse.json({ exists: true, people, folder: `https://drive.google.com/drive/folders/${id}` });
  } catch (e: unknown) {
    if (e instanceof DriveSetupError) return fail(502, e.message);
    return fail(502, String((e as Error)?.message ?? e).slice(0, 200));
  }
}
