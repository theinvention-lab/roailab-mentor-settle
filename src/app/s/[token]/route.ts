import { NextResponse } from "next/server";
import { resolve } from "@/lib/sched";
import { schedPage } from "@/lib/schedpage";

export const dynamic = "force-dynamic";

export async function GET(_r: Request, { params }: { params: { token: string } }) {
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };
  let ok = false;
  try {
    ok = !!(await resolve(params.token));
  } catch {
    ok = true; // 저장소가 잠시 안 열려도 페이지는 보여 주고, 화면에서 다시 시도하게 한다
  }
  if (!ok) {
    return new NextResponse(
      '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>일정 조율</title><body style="font:16px/1.6 sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#16222b"><h2>일정 조율</h2><p>유효하지 않은 링크입니다. 담당자에게 링크를 다시 요청해 주세요.</p></body></html>',
      { status: 404, headers }
    );
  }
  return new NextResponse(schedPage(params.token), { headers });
}
