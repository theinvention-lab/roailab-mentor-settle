import { NextResponse } from "next/server";
import { cleanName } from "@/lib/gdrive";

export const MAX_FILE = 20 * 1024 * 1024;
export const MAX_FILES = 15;
export const SUB_DS = "5c535368-99ab-47bf-a9b0-77452bcdc34d";

export const failJson = (status: number, message: string) => NextResponse.json({ code: "tool_error", message }, { status });

export type Fields = { person: string; rrn: string; account: string };

/** 제출자가 입력한 값을 검증·정리한다. 문제가 있으면 사용자에게 보여줄 문구를 던진다. */
export type FieldCheck = { rrn: boolean; account: boolean; rrnReq?: boolean; accountReq?: boolean };
export function checkFields(b: any, opts: FieldCheck = { rrn: true, account: true }): Fields {
  const person = cleanName(String(b?.name ?? ""), 30);
  if (!person) throw new Error("이름을 입력해 주세요");
  let rrn = "";
  const rrnRaw0 = String(b?.rrn ?? "").replace(/\s/g, "");
  if (opts.rrn && (opts.rrnReq !== false || rrnRaw0)) {
    const rrnRaw = rrnRaw0;
    if (!/^\d{6}-?\d{7}$/.test(rrnRaw)) throw new Error("주민등록번호는 13자리 숫자로 입력해 주세요");
    rrn = rrnRaw.replace(/^(\d{6})-?(\d{7})$/, "$1-$2");
  }
  let account = "";
  const bank0 = cleanName(String(b?.bank ?? ""), 20), num0 = String(b?.account ?? "").replace(/\s/g, "");
  if (opts.account && (opts.accountReq !== false || bank0 || num0)) {
    const bank = bank0;
    const num = num0;
    if (!bank) throw new Error("은행명을 입력해 주세요");
    if (!/^[0-9-]{6,25}$/.test(num)) throw new Error("계좌번호는 숫자와 하이픈만 입력해 주세요");
    account = `${bank} ${num}`;
  }
  return { person, rrn, account };
}

export type Question = { id: string; type: "text" | "long" | "choice"; label: string; required: boolean; options?: string[] };

/** 추가 질문(짧은 글·긴 글·선택)의 답을 검증한다. 필수인데 비었거나 선택지에 없는 값이면 문구를 던진다. */
export function checkAnswers(b: any, qs: Question[]): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  for (const q of qs) {
    const v = String(b?.answers?.[q.id] ?? "").replace(/\r/g, "").trim().slice(0, q.type === "long" ? 2000 : 300);
    if (!v) {
      if (q.required) throw new Error(`「${q.label}」을(를) 입력해 주세요`);
      continue;
    }
    if (q.type === "choice" && !(q.options ?? []).includes(v)) throw new Error(`「${q.label}」에서 선택지 중 하나를 골라 주세요`);
    out.push({ label: q.label, value: v });
  }
  return out;
}

const hits = new Map<string, number[]>();
/** 같은 주소에서 1시간에 30번까지만 접수 시작을 허용한다. (서버 인스턴스별 최선의 제한) */
export function rateLimited(request: Request): boolean {
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < 3600_000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 30;
}
