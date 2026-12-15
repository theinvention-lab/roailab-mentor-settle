import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { APP_ORIGIN } from "@/lib/notion-auth";
import { GMAIL_SCOPE, GMAIL_STATE_COOKIE, gmailClient, gmailConfigured, gmailRedirectUri } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  if (origin !== APP_ORIGIN && process.env.NODE_ENV === "production") return NextResponse.redirect(`${APP_ORIGIN}/api/gmail/start`);
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return NextResponse.redirect(`${origin}/login`);
  if (!gmailConfigured()) return NextResponse.redirect(`${origin}/?gmail=config`);
  const state = randomBytes(16).toString("hex");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", gmailClient().id);
  url.searchParams.set("redirect_uri", gmailRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  if (data.user.email) url.searchParams.set("login_hint", data.user.email);
  const res = NextResponse.redirect(url.toString());
  res.cookies.set(GMAIL_STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
