import crypto from "crypto";
import { archiveRootId, findChild, findOrCreateFolder, listEntries, readText, updateFile, uploadFile } from "@/lib/gdrive";
import { macCode, verifyToken } from "@/lib/ticket";
import { cleanRecipients, sendMail, seal, unseal, type GmailConn } from "@/lib/gmail";
import { APP_ORIGIN } from "@/lib/notion-auth";

// 멘토·멘티 일정 조율. 멘토(프로그램+이름+소속)마다 고정 링크가 있고, 링크 안의 서명이 곧 인증이다.
// 저장: 아카이브 루트의 _일정조율/<해시>.json (멘토 1명당 파일 1개). 시간은 모두 한국 시간 "YYYY-MM-DDTHH:00".
export const SCHED_DIR = "_일정조율";
const SENDER_FILE = "_sender.json";
export const DAYS = 14, H0 = 9, H1 = 20; // 오늘부터 14일, 시작 시각 9시~20시(1시간 단위)

export type Role = "mentor" | "mentee";
export type Rec = {
  v: 1; code: string; custom?: boolean; hidden?: boolean; prog: string; name: string; org: string;
  avail: Record<Role, string[]>;
  email: Partial<Record<Role, string>>;
  confirmed?: { slot: string; by: Role; at: string };
  mail?: { ok: boolean; msg: string; to: string[] };
  updatedAt: string;
};
export type Who = { p: string; n: string; o: string };

// 링크는 짧은 코드다. 멘토 링크는 (프로그램·이름·소속)에서 항상 같은 코드가 나오고, 직접 추가한 일정은 c-로 시작하는 무작위 코드다.
export const codeOf = (w: Who) => macCode(`sched|${w.p}|${w.n}|${w.o}`, 12);
export const urlFor = (code: string) => `${APP_ORIGIN}/s/${code}`;
const OLD = (t: string) => verifyToken<{ p: string; n: string; o: string }>(t, "sched");
export const validCode = (c: string) => /^[0-9a-f]{12}$/.test(c) || /^c-[a-z0-9]{9}$/.test(c);

const pad = (n: number) => String(n).padStart(2, "0");
export function kstNow() {
  const d = new Date(Date.now() + 9 * 3600_000);
  return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, hour: d.getUTCHours(), ms: d.getTime() };
}
export function windowDays(): string[] {
  const n = kstNow(), base = Date.parse(n.date + "T00:00:00Z");
  return Array.from({ length: DAYS }, (_, i) => new Date(base + i * 86400_000).toISOString().slice(0, 10));
}
export function cleanSlots(raw: unknown): string[] {
  const days = new Set(windowDays()), n = kstNow(), cur = `${n.date}T${pad(n.hour)}:00`;
  const out = new Set<string>();
  for (const s of Array.isArray(raw) ? raw : []) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):00$/.exec(String(s));
    if (!m || !days.has(m[1])) continue;
    const h = Number(m[2]);
    if (h < H0 || h > H1 || String(s) <= cur) continue;
    out.add(String(s));
  }
  return Array.from(out).sort().slice(0, 300);
}

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export function fmtSlot(slot: string): string {
  const [d, t] = slot.split("T"), [y, m, dd] = d.split("-").map(Number), h = Number(t.slice(0, 2));
  return `${m}월 ${dd}일(${DOW[new Date(y, m - 1, dd).getDay()]}) ${pad(h)}:00~${pad(h + 1)}:00 (한국 시간)`;
}
export function calendarLink(slot: string, title: string): string {
  const [d, t] = slot.split("T"), [y, m, dd] = d.split("-").map(Number), h = Number(t.slice(0, 2));
  const z = (hh: number) => new Date(Date.UTC(y, m - 1, dd, hh - 9)).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(title) + "&dates=" + z(h) + "/" + z(h + 1);
}

// 폴더 id는 한 번 찾으면 서버 인스턴스가 살아 있는 동안 기억한다 (매 요청마다 Drive를 다시 조회하지 않도록)
let dirMemo: { id: string } | null = null;
const dirFind = async () => (dirMemo ??= await findChild(archiveRootId(), SCHED_DIR, true));
const dirMake = async () => (dirMemo ??= await findOrCreateFolder(archiveRootId(), SCHED_DIR));
const blank = (w: Who, code = codeOf(w)): Rec => ({ v: 1, code, prog: w.p, name: w.n, org: w.o, avail: { mentor: [], mentee: [] }, email: {}, updatedAt: new Date().toISOString() });
const cleanSlots0 = (a: unknown): string[] => (Array.isArray(a) ? a.map(String).filter((s) => /^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(s)) : []);

function parseRec(j: any, code: string): Rec | null {
  if (!j || typeof j.name !== "string") return null;
  const rec = blank({ p: String(j.prog ?? ""), n: j.name, o: String(j.org ?? "") }, code);
  rec.avail = { mentor: cleanSlots0(j?.avail?.mentor), mentee: cleanSlots0(j?.avail?.mentee) };
  rec.email = { mentor: j?.email?.mentor || undefined, mentee: j?.email?.mentee || undefined };
  if (j?.confirmed?.slot) rec.confirmed = j.confirmed;
  if (j?.mail) rec.mail = j.mail;
  if (j?.custom) rec.custom = true;
  if (j?.hidden) rec.hidden = true;
  return rec;
}

export type Loaded = { rec: Rec; fileId?: string };
const cache = new Map<string, { v: Loaded; at: number }>();
const TTL = 8000;

/** 코드로 읽는다. 기록이 아직 없는 멘토 링크(who가 주어진 경우)는 빈 기록을 돌려준다. */
export async function loadRec(code: string, who?: Who, fresh = true): Promise<Loaded | null> {
  const hit = cache.get(code);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.v;
  const d = await dirFind();
  const f = d ? await findChild(d.id, `${code}.json`, false) : null;
  let v: Loaded | null = null;
  if (f) {
    try {
      const rec = parseRec(JSON.parse(await readText(f.id)), code);
      v = rec ? { rec, fileId: f.id } : null;
    } catch {
      v = null;
    }
  } else if (who) v = { rec: blank(who, code) };
  if (v) cache.set(code, { v, at: Date.now() });
  return v;
}

/** 링크의 값(짧은 코드 또는 예전에 만든 긴 서명 토큰)으로 기록을 찾는다. */
export async function resolve(token: string): Promise<Loaded | null> {
  const t = decodeURIComponent(String(token ?? ""));
  if (t.includes(".")) {
    const p = OLD(t);
    if (!p || typeof p.p !== "string" || typeof p.n !== "string") return null;
    const w = { p: p.p, n: p.n, o: String(p.o ?? "") };
    return loadRec(codeOf(w), w);
  }
  if (!validCode(t)) return null;
  const v = await loadRec(t);
  return v && !v.rec.hidden ? v : null;
}

export async function saveRec(rec: Rec, fileId?: string): Promise<string | undefined> {
  rec.updatedAt = new Date().toISOString();
  const buf = Buffer.from(JSON.stringify(rec), "utf8");
  let id = fileId;
  if (fileId) await updateFile(fileId, buf, "application/json");
  else {
    const d = await dirMake();
    const up: any = await uploadFile(d.id, `${rec.code}.json`, buf, "application/json");
    id = up?.id;
  }
  cache.set(rec.code, { v: { rec, fileId: id }, at: Date.now() });
  return id;
}

export const newCustomCode = () => "c-" + crypto.randomBytes(8).toString("hex").replace(/[^a-z0-9]/g, "").slice(0, 9).padEnd(9, "0");

/** 지난 시간은 화면과 확정 판단에서 뺀다. */
export const future = (a: string[]) => cleanSlots(a);

export type SchedState = "none" | "mentor" | "mentee" | "both" | "confirmed";
export function stateOf(r: Rec): SchedState {
  if (r.confirmed) return "confirmed";
  const m = future(r.avail.mentor).length > 0, e = future(r.avail.mentee).length > 0;
  return m && e ? "both" : m ? "mentor" : e ? "mentee" : "none";
}

// ---- 확정 메일: 코디네이터가 Gmail을 연결해 두면 그 계정으로 보낸다 (암호화해 Drive에 보관) ----
export async function saveSender(conn: GmailConn) {
  const d = await dirMake();
  const f = await findChild(d.id, SENDER_FILE, false);
  const buf = Buffer.from(JSON.stringify({ v: 1, s: seal(conn) }), "utf8");
  if (f) await updateFile(f.id, buf, "application/json");
  else await uploadFile(d.id, SENDER_FILE, buf, "application/json");
}
export async function loadSender(): Promise<GmailConn | null> {
  const d = await dirFind();
  if (!d) return null;
  const f = await findChild(d.id, SENDER_FILE, false);
  if (!f) return null;
  try {
    return unseal<GmailConn>(JSON.parse(await readText(f.id)).s);
  } catch {
    return null;
  }
}

export async function mailConfirmed(rec: Rec): Promise<NonNullable<Rec["mail"]>> {
  const to = cleanRecipients([rec.email.mentor, rec.email.mentee].filter(Boolean).join(","));
  if (!rec.confirmed) return { ok: false, msg: "확정된 일정이 없습니다", to };
  if (!to.length) return { ok: false, msg: "받는 사람 이메일이 없어 메일을 보내지 않았습니다", to };
  const conn = await loadSender().catch(() => null);
  if (!conn) return { ok: false, msg: "발송 계정(Gmail)이 연결되지 않아 메일을 보내지 않았습니다", to };
  const when = fmtSlot(rec.confirmed.slot);
  const title = rec.custom ? rec.name : `멘토링 (${rec.name}${rec.org ? " · " + rec.org : ""})`;
  const body = [
    "안녕하세요. 멘토링 일정이 아래와 같이 확정되었습니다.",
    "",
    `■ 일정: ${when}`,
    rec.custom ? `■ 일정명: ${rec.name}` : `■ 멘토: ${rec.name}${rec.org ? " (" + rec.org + ")" : ""}`,
    "",
    "캘린더에 추가: " + calendarLink(rec.confirmed.slot, title),
    "",
    "일정을 바꿔야 하면 아래 링크에서 「일정 다시 잡기」를 눌러 주세요.",
    urlFor(rec.code),
  ].join("\n");
  try {
    await sendMail(conn, to, `[일정 확정] ${fmtSlot(rec.confirmed.slot).replace(" (한국 시간)", "")} 멘토링`, body);
    return { ok: true, msg: "확정 메일을 보냈습니다", to };
  } catch (e) {
    return { ok: false, msg: String((e as Error)?.message ?? e).slice(0, 160), to };
  }
}

/** 목록에서 뺀다(링크도 닫힘). 기록을 읽지 않고 바로 덮어써서 빠르다. 멘토 링크는 같은 코드로 숨김 표시만 남는다. */
export async function hideRec(code: string, w: Who, custom: boolean) {
  const hit = cache.get(code);
  let fileId = hit?.v.fileId;
  if (!fileId) {
    const d = await dirFind();
    fileId = d ? (await findChild(d.id, `${code}.json`, false))?.id : undefined;
  }
  const rec = blank(w, code);
  rec.hidden = true;
  if (custom) rec.custom = true;
  await saveRec(rec, fileId);
}

export type Row = { code: string; custom: boolean; name: string; org: string; url: string; state: SchedState; slot?: string; mail?: Rec["mail"]; email: Rec["email"] };
const rowOf = (r: Rec): Row => ({ code: r.code, custom: !!r.custom, name: r.name, org: r.org, url: urlFor(r.code), state: stateOf(r), slot: r.confirmed?.slot, mail: r.mail, email: r.email });

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

/** 멘토 목록과 직접 추가한 일정의 상태. 없는 멘토 기록은 여기서 만들어 링크가 항상 열리게 한다. */
export async function listStates(items: Who[], prog: string): Promise<Row[]> {
  const d = await dirFind();
  const names = new Map<string, string>();
  if (d) (await listEntries(d.id)).forEach((e) => names.set(e.name, e.id));
  const mentors = await pool(items, 10, async (w) => {
    const code = codeOf(w), id = names.get(`${code}.json`);
    if (id) {
      const hit = cache.get(code);
      if (hit && Date.now() - hit.at < TTL) return hit.v.rec.hidden ? null : rowOf(hit.v.rec);
      const v = await loadRec(code, w);
      return v!.rec.hidden ? null : rowOf(v!.rec);
    }
    const rec = blank(w, code);
    await saveRec(rec);
    return rowOf(rec);
  });
  const mentorRows = mentors.filter((r): r is Row => !!r);
  const customIds = Array.from(names.entries()).filter(([n]) => n.startsWith("c-") && n.endsWith(".json")).map(([n]) => n.slice(0, -5));
  const customs = (await pool(customIds, 10, async (c) => (await loadRec(c, undefined, false))?.rec)).filter((r): r is Rec => !!r && !!r.custom && !r.hidden && r.prog === prog);
  customs.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  return [...mentorRows, ...customs.map(rowOf)];
}
