import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { APP_ORIGIN, STATE_COOKIE, redirectUri } from "@/lib/notion-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  // 사이트 주소가 등록한 주소와 다르면 쿠키가 다른 주소에 저장되므로 등록된 주소로 보낸다.
  if (origin !== APP_ORIGIN && process.env.NODE_ENV === "production") return NextResponse.redirect(`${APP_ORIGIN}/api/notion/start`);
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return NextResponse.redirect(`${origin}/login`);
  const id = process.env.NOTION_CLIENT_ID?.trim();
  if (!id) return new NextResponse("서버에 NOTION_CLIENT_ID가 설정되지 않았습니다. Vercel 환경변수를 확인하세요.", { status: 500 });

  const state = randomBytes(16).toString("hex");
  const url = new URL("https://api.notion.com/v1/oauth/authorize");
  url.searchParams.set("client_id", id);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("owner", "user");
  url.searchParams.set("redirect_uri", redirectUri(origin));
  url.searchParams.set("state", state);
  const res = NextResponse.redirect(url.toString());
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
