import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { APP_ORIGIN, STATE_COOKIE, TOKEN_COOKIE, redirectUri } from "@/lib/notion-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const u = new URL(request.url);
  const origin = APP_ORIGIN;
  const back = (q: string, d = "") => NextResponse.redirect(`${origin}/?notion=${q}${d ? "&d=" + encodeURIComponent(d.slice(0, 200)) : ""}`);

  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return NextResponse.redirect(`${origin}/login`);

  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");
  const cookieState = request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(STATE_COOKIE + "="))?.split("=")[1];
  if (u.searchParams.get("error")) return back("denied");
  if (!code || !state || state !== cookieState) return back("state");

  const id = process.env.NOTION_CLIENT_ID?.trim();
  const secret = process.env.NOTION_CLIENT_SECRET?.trim();
  if (!id || !secret) return back("config");

  const r = await fetch("https://api.notion.com/v1/oauth/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64"),
      "Content-Type": "application/json",
      "Notion-Version": "2025-09-03",
    },
    body: JSON.stringify({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) }),
    cache: "no-store",
  });
  if (!r.ok) {
    let msg = "";
    try { const e = await r.json(); msg = `${r.status} ${e.error ?? ""} ${e.error_description ?? e.message ?? ""}`; } catch { msg = String(r.status); }
    return back("token", msg);
  }
  const j = await r.json();
  if (!j.access_token) return back("token", "응답에 키가 없습니다");

  const res = back("ok");
  res.cookies.set(TOKEN_COOKIE, j.access_token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  res.cookies.delete(STATE_COOKIE);
  return res;
}
