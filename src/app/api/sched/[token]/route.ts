import { NextResponse } from "next/server";
import { DAYS, H0, H1, cleanSlots, future, mailConfirmed, resolve, saveRec, stateOf, windowDays, type Rec, type Role } from "@/lib/sched";
import { cleanRecipients } from "@/lib/gmail";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const fail = (status: number, message: string) => NextResponse.json({ message }, { status, headers: { "cache-control": "no-store" } });
const other = (r: Role): Role => (r === "mentor" ? "mentee" : "mentor");

function view(rec: Rec) {
  return {
    mentor: { name: rec.name, org: rec.org, custom: !!rec.custom },
    days: windowDays(), h0: H0, h1: H1, daysN: DAYS,
    avail: { mentor: future(rec.avail.mentor), mentee: future(rec.avail.mentee) },
    confirmed: rec.confirmed ?? null,
    mail: rec.mail ? { ok: rec.mail.ok, msg: rec.mail.msg } : null,
    state: stateOf(rec),
  };
}

// 링크의 서명이 인증이다. 로그인 없이 멘토·멘티가 쓴다.
export async function GET(_r: Request, { params }: { params: { token: string } }) {
  try {
    const v = await resolve(params.token);
    if (!v) return fail(404, "유효하지 않은 링크입니다");
    return NextResponse.json(view(v.rec), { headers: { "cache-control": "no-store" } });
  } catch {
    return fail(503, "일정 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export async function POST(request: Request, { params }: { params: { token: string } }) {
  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return fail(400, "잘못된 요청입니다");
  }
  const role = b.role === "mentor" || b.role === "mentee" ? (b.role as Role) : null;
  if (!role) return fail(400, "멘토인지 멘티인지 먼저 골라 주세요");
  try {
    const v = await resolve(params.token);
    if (!v) return fail(404, "유효하지 않은 링크입니다");
    const { rec, fileId } = v;
    const em = cleanRecipients(b.email)[0];
    if (em) rec.email[role] = em.slice(0, 120);
    const act = String(b.action ?? "");
    if (act === "avail") {
      rec.avail[role] = cleanSlots(b.slots);
    } else if (act === "confirm") {
      if (rec.confirmed) return fail(409, "이미 확정된 일정이 있습니다");
      const slot = cleanSlots([b.slot])[0];
      if (!slot || !rec.avail[other(role)].includes(slot)) return fail(400, "상대가 가능하다고 한 시간만 확정할 수 있습니다");
      rec.confirmed = { slot, by: role, at: new Date().toISOString() };
      rec.mail = await mailConfirmed(rec);
    } else if (act === "reset") {
      delete rec.confirmed;
      delete rec.mail;
    } else {
      return fail(400, "알 수 없는 요청입니다");
    }
    await saveRec(rec, fileId);
    return NextResponse.json(view(rec), { headers: { "cache-control": "no-store" } });
  } catch {
    return fail(503, "저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
