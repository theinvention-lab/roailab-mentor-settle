import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { APP_ORIGIN } from "@/lib/notion-auth";
import { GMAIL_COOKIE, GMAIL_STATE_COOKIE, gmailClient, gmailRedirectUri, seal } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const u = new URL(request.url);
  const back = (q: string, d = "") => NextResponse.redirect(`${APP_ORIGIN}/?gmail=${q}${d ? "&d=" + encodeURIComponent(d.slice(0, 160)) : ""}`);
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return NextResponse.redirect(`${APP_ORIGIN}/login`);
  const code = u.searchParams.get("code");
  const state = u.searchParams.get("state");
  const cookieState = request.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(GMAIL_STATE_COOKIE + "="))?.split("=")[1];
  if (u.searchParams.get("error")) return back("denied");
  if (!code || !state || state !== cookieState) return back("state");
  const { id, secret } = gmailClient();
  if (!id || !secret) return back("config");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: gmailRedirectUri(), grant_type: "authorization_code" }),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.refresh_token) return back("token", `${r.status} ${j.error ?? ""} ${j.error_description ?? (j.refresh_token ? "" : "허락 키를 받지 못했습니다")}`);
  let email = "";
  try {
    email = String(JSON.parse(Buffer.from(String(j.id_token).split(".")[1], "base64url").toString("utf8")).email ?? "").toLowerCase();
  } catch {
    /* id_token 없음 */
  }
  if (!email || !isAllowedEmail(email)) return back("domain", email);
  if (!String(j.scope ?? "").includes("gmail.send")) return back("scope");
  const res = back("ok");
  res.cookies.set(GMAIL_COOKIE, seal({ rt: j.refresh_token, email }), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180 });
  res.cookies.delete(GMAIL_STATE_COOKIE);
  return res;
}
