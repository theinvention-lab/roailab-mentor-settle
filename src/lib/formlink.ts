/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import { ALL_DOCS, DOC_NOTES } from "@/lib/docs";
import { archiveRootId, cleanName, findChild, findOrCreateFolder, readText, uploadFile } from "@/lib/gdrive";
import { verifyToken } from "@/lib/ticket";

// 제출 폼 링크의 설정(라벨·서류·폴더 경로)은 Drive 루트의 「_폼링크」 폴더에 <코드>.json 으로 저장한다.
// 링크에는 8자리 코드만 들어가서 짧다. 링크를 없애려면 그 json 파일을 삭제하면 된다.
export const LINK_DIR = "_폼링크";
export type ItemType = "name" | "rrn" | "account" | "file" | "text" | "long" | "choice";
export type Item = { id: string; type: ItemType; label: string; note: string; required: boolean; prop?: string; options?: string[] };
export type FieldOpts = { rrn: boolean; account: boolean; rrnReq: boolean; accountReq: boolean }; // 이름은 폴더 이름으로 쓰여 항상 받는다
export type FormCfg = { label: string; docs: string[]; path: string[]; fields: FieldOpts; form: { title: string; lead: string; items: Item[] } };

export const DEFAULT_TITLE = "서류 제출";
export const DEFAULT_LEAD = "정산을 위해 아래 정보와 서류를 제출해 주세요.";
const BASE_NOTE: Record<string, string> = { name: "통장사본 예금주와 같게 입력해 주세요", rrn: "원천징수 소득 신고에만 사용합니다", account: "통장사본과 같게 입력해 주세요" };
const BASE_LABEL: Record<string, string> = { name: "이름", rrn: "주민등록번호", account: "계좌" };
const TYPES = ["name", "rrn", "account", "file", "text", "long", "choice"];

/** 예전 링크(서류 목록과 입력 정보 선택만 있는 설정)를 새 형식의 질문 목록으로 바꾼다. */
export function defaultItems(docs: string[], f: { rrn?: boolean; account?: boolean } = {}): Item[] {
  const it: Item[] = [{ id: "name", type: "name", label: BASE_LABEL.name, note: BASE_NOTE.name, required: true }];
  if (f.rrn !== false) it.push({ id: "rrn", type: "rrn", label: BASE_LABEL.rrn, note: BASE_NOTE.rrn, required: true });
  if (f.account !== false) it.push({ id: "account", type: "account", label: BASE_LABEL.account, note: BASE_NOTE.account, required: true });
  docs.forEach((d, i) => it.push({ id: `doc${i}`, type: "file", prop: d, label: d, note: DOC_NOTES[d] ?? "", required: true }));
  return it;
}

/** 설정자가 보낸 질문 목록을 검증·정리한다. 이상하면 버린다. */
export function sanitizeItems(raw: unknown): Item[] {
  const src = Array.isArray(raw) ? raw.slice(0, 30) : [];
  const out: Item[] = [];
  const ids = new Set<string>();
  const props = new Set<string>();
  let hasName = false;
  src.forEach((r: any, i) => {
    const type = String(r?.type ?? "");
    if (!TYPES.includes(type)) return;
    if (["name", "rrn", "account"].includes(type) && out.some((x) => x.type === type)) return;
    let id = String(r?.id ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24) || `q${i}`;
    while (ids.has(id)) id += "x";
    const label = cleanName(String(r?.label ?? ""), 60) || BASE_LABEL[type] || "";
    if (!label) return;
    const it: Item = { id, type: type as ItemType, label, note: cleanName(String(r?.note ?? ""), 200), required: type === "name" ? true : r?.required !== false };
    if (type === "file") {
      const prop = ALL_DOCS.includes(String(r?.prop)) ? String(r.prop) : cleanName(String(r?.prop || label), 40);
      if (!prop || props.has(prop)) return;
      props.add(prop);
      it.prop = prop;
    }
    if (type === "choice") {
      const options = Array.from(new Set((Array.isArray(r?.options) ? r.options : []).map((o: unknown) => cleanName(String(o), 40)).filter(Boolean))).slice(0, 12) as string[];
      if (options.length < 2) return;
      it.options = options;
    }
    ids.add(id);
    if (type === "name") hasName = true;
    out.push(it);
  });
  if (!hasName) out.unshift({ id: "name", type: "name", label: BASE_LABEL.name, note: BASE_NOTE.name, required: true });
  return out.slice(0, 30);
}

export const fieldOpts = (items: Item[]): FieldOpts => {
  const r = items.find((x) => x.type === "rrn"), a = items.find((x) => x.type === "account");
  return { rrn: !!r, account: !!a, rrnReq: r ? r.required : false, accountReq: a ? a.required : false };
};

const cache = new Map<string, { cfg: FormCfg; at: number }>();
const TTL = 10 * 60_000;

export async function createFormLink(cfg: FormCfg): Promise<string> {
  const dir = await findOrCreateFolder(archiveRootId(), LINK_DIR);
  const id = crypto.randomBytes(6).toString("base64url"); // 8자
  await uploadFile(dir.id, `${id}.json`, Buffer.from(JSON.stringify({ v: 2, label: cfg.label, path: cfg.path, form: cfg.form, createdAt: new Date().toISOString() }), "utf8"), "application/json");
  cache.set(id, { cfg, at: Date.now() });
  return id;
}

export function buildCfg(label: string, path: string[], rawItems: unknown, title: unknown, lead: unknown): FormCfg | null {
  const items = sanitizeItems(rawItems);
  const docs = items.filter((x) => x.type === "file").map((x) => x.prop as string);
  if (!label || !path.length || items.length < 2) return null;
  return {
    label, docs, path, fields: fieldOpts(items),
    form: { title: cleanName(String(title ?? ""), 60) || DEFAULT_TITLE, lead: cleanName(String(lead ?? ""), 300) || DEFAULT_LEAD, items },
  };
}

function clean(j: any): FormCfg | null {
  const label = cleanName(String(j?.label ?? ""), 40);
  const path = Array.isArray(j?.path) ? j.path.map((x: unknown) => cleanName(String(x))).filter(Boolean) : [];
  if (j?.form && Array.isArray(j.form.items)) return buildCfg(label, path, j.form.items, j.form.title, j.form.lead);
  // 예전 형식: 서류 목록(+입력 정보 선택)만 있는 링크
  const docs = Array.isArray(j?.docs) ? ALL_DOCS.filter((d) => j.docs.includes(d)) : [];
  if (!docs.length) return null;
  const f = j?.fields ?? {};
  return buildCfg(label, path, defaultItems(docs, { rrn: f.rrn !== false, account: f.account !== false }), "", "");
}

/** 링크 코드(또는 예전 서명 토큰)로 설정을 찾는다. 없으면 null. */
export async function loadFormConfig(ref: string): Promise<FormCfg | null> {
  if (ref.includes(".")) return clean(verifyToken(ref, "form")); // 예전에 만든 긴 링크도 계속 동작
  if (!/^[A-Za-z0-9_-]{8}$/.test(ref)) return null;
  const hit = cache.get(ref);
  if (hit && Date.now() - hit.at < TTL) return hit.cfg;
  const dir = await findChild(archiveRootId(), LINK_DIR, true);
  if (!dir) return null;
  const f = await findChild(dir.id, `${ref}.json`, false);
  if (!f) return null;
  const cfg = clean(JSON.parse(await readText(f.id)));
  if (cfg) cache.set(ref, { cfg, at: Date.now() });
  return cfg;
}
