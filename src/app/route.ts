import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { GUIDE_HTML } from "@/guide/html.generated";
import { notionConnected } from "@/lib/notion-auth";
import { isAdminEmail } from "@/lib/admin";
import { SHIM } from "@/guide/shim";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const who = (data.user.email ?? "").replace(/[<>&"]/g, "");
  const bar =
    `<form method="post" action="/auth/signout" style="position:fixed;right:10px;bottom:10px;z-index:30;display:flex;gap:8px;align-items:center;background:#fff;border:1px solid #d5dfe4;border-radius:999px;padding:4px 6px 4px 12px;font:12.5px sans-serif;color:#566874;box-shadow:0 1px 4px rgba(0,0,0,.12)">${who}${isAdminEmail(data.user.email) ? '<a href="/admin" style="color:#566874;text-decoration:none">관리자</a>' : ''}${notionConnected() ? '<a href="/api/notion/start" style="color:#1d6b3a;text-decoration:none">노션 연결됨 · 다시 연결</a>' : '<a href="/api/notion/start" style="background:#0b6e75;color:#fff;border-radius:999px;padding:3px 10px;text-decoration:none">노션 연결</a>'}<button style="border:0;background:#e8eff1;border-radius:999px;padding:3px 10px;font:inherit;cursor:pointer">로그아웃</button></form>`;
  const sp = new URL(request.url).searchParams;
  const nr = sp.get("notion");
  const detail = (sp.get("d") ?? "").replace(/[<>&"]/g, "");
  const msgs: Record<string, string> = {
    ok: "노션 연결이 완료되었습니다.",
    denied: "노션에서 허락하지 않아 연결되지 않았습니다.",
    state: "연결 확인값이 맞지 않습니다. 「노션 연결」을 처음부터 다시 눌러 주세요.",
    config: "서버에 노션 클라이언트 ID/시크릿이 없습니다.",
    token: "노션 키를 받지 못했습니다.",
  };
  const gr = sp.get("gmail");
  const gmsgs: Record<string, string> = {
    ok: "Gmail 연결이 완료되었습니다. 메일 단계에서 바로 보낼 수 있습니다.",
    denied: "구글에서 허락하지 않아 연결되지 않았습니다.",
    state: "연결 확인값이 맞지 않습니다. 「Gmail 연결」을 처음부터 다시 눌러 주세요.",
    config: "서버에 구글 연결 설정(GOOGLE_OAUTH_CLIENT_ID/SECRET)이 없습니다.",
    token: "구글에서 허락 키를 받지 못했습니다.",
    domain: "회사 계정(@roailab.com)으로 연결해 주세요.",
    scope: "「메일 보내기」 권한을 허락해야 합니다. 다시 연결해 주세요.",
  };
  const pick = nr ? { ok: nr === "ok", t: msgs[nr] ?? "알 수 없는 결과" } : gr ? { ok: gr === "ok", t: gmsgs[gr] ?? "알 수 없는 결과" } : null;
  const note = pick
    ? `<div style="position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:50;background:${pick.ok ? "#dcf1e3" : "#fbe2df"};color:#12202a;border-radius:10px;padding:10px 16px;font:14px sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.2)">${pick.t}${detail ? " (" + detail + ")" : ""}</div>`
    : "";
  const html = GUIDE_HTML.replace("<body>", "<body>" + SHIM + bar + note);
  return new NextResponse(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
