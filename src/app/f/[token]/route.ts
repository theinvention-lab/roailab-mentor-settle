import { NextResponse } from "next/server";
import { loadFormConfig, type FormCfg } from "@/lib/formlink";
import { formPage } from "@/lib/formpage";

export const dynamic = "force-dynamic";

const page = (status: number, body: string) =>
  new NextResponse(
    `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>서류 제출</title><body style="font:16px/1.6 sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#16222b"><h2>서류 제출</h2><p>${body}</p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }
  );

export async function GET(_request: Request, { params }: { params: { token: string } }) {
  let cfg: FormCfg | null = null;
  try {
    cfg = await loadFormConfig(decodeURIComponent(params.token));
  } catch {
    return page(503, "접수 준비가 되지 않았습니다. 담당자에게 문의해 주세요.");
  }
  if (!cfg) return page(404, "유효하지 않은 제출 링크입니다. 담당자에게 새 링크를 요청해 주세요.");
  return new NextResponse(formPage(params.token, cfg.form), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
  });
}
