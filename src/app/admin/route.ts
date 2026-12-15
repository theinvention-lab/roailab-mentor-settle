import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { isAdminEmail } from "@/lib/admin";
import { ADMIN_HTML } from "@/lib/adminpage";

export const dynamic = "force-dynamic";

// 관리자 화면: 로그인 → 관리자 이메일 확인. 관리자가 아니면 앱 첫 화면으로 돌려보낸다.
export async function GET(request: Request) {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return NextResponse.redirect(new URL("/login", request.url));
  if (!isAdminEmail(data.user.email)) return NextResponse.redirect(new URL("/", request.url));
  return new NextResponse(ADMIN_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
