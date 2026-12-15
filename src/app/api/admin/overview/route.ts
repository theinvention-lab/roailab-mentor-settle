import { NextResponse } from "next/server";
import { ADMIN_EMAILS, adminEmail, listMembers } from "@/lib/admin";
import { BUILTIN } from "@/lib/budget";
import { driveConfigured, serviceAccountEmail } from "@/lib/gdrive";
import { listOverrides, listPrograms } from "@/lib/programs";
import { gmailConfigured } from "@/lib/gmail";
import { notionConnected } from "@/lib/notion-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// 관리자 화면 데이터: 회원 · 프로그램 · 연결 상태
export async function GET() {
  const me = await adminEmail();
  if (!me) return NextResponse.json({ code: "forbidden", message: "관리자만 볼 수 있습니다" }, { status: 403 });
  const [members, custom, ov] = await Promise.all([listMembers(), driveConfigured() ? listPrograms().catch(() => []) : Promise.resolve([]), driveConfigured() ? listOverrides().catch(() => ({}) as Record<string, { notionUrl: string }>) : Promise.resolve({} as Record<string, { notionUrl: string }>)]);
  return NextResponse.json({
    me,
    admins: ADMIN_EMAILS,
    members,
    builtin: Object.entries(BUILTIN).map(([id, c]) => ({ id, name: c.name, notionUrl: ov[id]?.notionUrl || c.notion, changed: !!ov[id] })),
    programs: custom.map((p) => ({ id: p.id, name: p.name, notionUrl: p.notionUrl, driveUrl: p.driveUrl, archivePath: p.archivePath, sheetUrl: p.sheetUrl, createdBy: p.createdBy, createdAt: p.createdAt })),
    connections: {
      notion: notionConnected(),
      drive: driveConfigured(),
      serviceAccount: serviceAccountEmail(),
      gmailOAuth: gmailConfigured(),
      supabaseAdminKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
    },
  });
}
