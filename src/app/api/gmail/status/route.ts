import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAllowedEmail } from "@/lib/domain";
import { gmailConfigured, readConn } from "@/lib/gmail";

export const dynamic = "force-dynamic";

export async function GET() {
  const { data } = await createClient().auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return NextResponse.json({ message: "로그인이 필요합니다" }, { status: 401 });
  const c = gmailConfigured() ? readConn() : null;
  return NextResponse.json({ configured: gmailConfigured(), connected: !!c, email: c?.email ?? "" });
}
