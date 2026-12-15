import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/ticket";
import { relayChunk } from "@/lib/gdrive";
import { MAX_FILE, failJson } from "@/lib/submit-common";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 2단계: 브라우저가 보낸 파일 조각(3MB 이하)을 Drive 업로드 세션으로 전달한다.
export async function POST(request: Request) {
  const t = verifyToken<{ session: string; size: number }>(request.headers.get("x-file-token") ?? "", "file");
  if (!t) return failJson(403, "업로드 세션이 만료되었습니다. 처음부터 다시 제출해 주세요.");
  const start = Number(request.headers.get("x-start"));
  const total = Number(request.headers.get("x-total"));
  const buf = Buffer.from(await request.arrayBuffer());
  if (!Number.isInteger(start) || start < 0 || total !== t.size || total > MAX_FILE) return failJson(400, "잘못된 업로드 요청입니다");
  if (buf.length < 1 || buf.length > 4 * 1024 * 1024 || start + buf.length > total) return failJson(400, "잘못된 파일 조각입니다");
  try {
    return NextResponse.json(await relayChunk(t.session, start, total, buf));
  } catch (e: any) {
    return failJson(502, String(e?.message ?? e).slice(0, 160));
  }
}
