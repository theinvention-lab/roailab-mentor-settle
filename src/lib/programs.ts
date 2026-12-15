/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "crypto";
import { archiveRootId, cleanName, fileMeta, findChild, findOrCreateFolder, readText, updateFile, uploadFile } from "@/lib/gdrive";

// 화면에서 추가한 프로그램은 Drive 루트의 「_프로그램/programs.json」에 저장한다. (팀 공유)
export type Program = {
  id: string;
  name: string;
  notionUrl: string;
  ds: string;
  titleProp: string;
  dateProp: string;
  catProp: string;
  driveUrl: string;
  archivePath: string;
  sheetUrl: string;
  sheetId: string;
  createdBy: string;
  createdAt: string;
};

const DIR = "_프로그램";
const FILE = "programs.json";
let cache: { at: number; list: Program[] } | null = null;

async function fileId(create: boolean): Promise<string | null> {
  const root = archiveRootId();
  const dir = create ? (await findOrCreateFolder(root, DIR)).id : (await findChild(root, DIR, true))?.id;
  if (!dir) return null;
  const hit = await findChild(dir, FILE, false);
  if (hit) return hit.id;
  if (!create) return null;
  return (await uploadFile(dir, FILE, Buffer.from("[]"), "application/json")).id;
}

export async function listPrograms(): Promise<Program[]> {
  if (cache && Date.now() - cache.at < 20_000) return cache.list;
  let list: Program[] = [];
  try {
    const id = await fileId(false);
    if (id) {
      const j = JSON.parse(await readText(id));
      if (Array.isArray(j)) list = j;
    }
  } catch {
    list = cache?.list ?? [];
  }
  cache = { at: Date.now(), list };
  return list;
}

async function save(list: Program[]) {
  const id = (await fileId(true))!;
  await updateFile(id, Buffer.from(JSON.stringify(list)), "application/json");
  cache = { at: Date.now(), list };
}

export async function addProgram(p: Omit<Program, "id" | "createdAt">): Promise<Program> {
  const list = [...(await listPrograms())];
  const full: Program = { ...p, id: "p" + crypto.randomBytes(4).toString("hex"), createdAt: new Date().toISOString() };
  list.push(full);
  await save(list);
  return full;
}

export async function updateProgram(id: string, patch: Partial<Omit<Program, "id" | "createdAt" | "createdBy" | "name">>): Promise<Program | null> {
  const list = [...(await listPrograms())];
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return null;
  list[i] = { ...list[i], ...patch };
  await save(list);
  return list[i];
}

// 기본 프로그램(NEST·강남구청·청진기)의 노션 연결을 바꾼 기록: _프로그램/overrides.json
export type Override = { notionUrl: string; ds: string; titleProp: string; dateProp: string; catProp: string };
const OV_FILE = "overrides.json";
let ovCache: { at: number; map: Record<string, Override> } | null = null;
async function ovId(create: boolean): Promise<string | null> {
  const root = archiveRootId();
  const dir = create ? (await findOrCreateFolder(root, DIR)).id : (await findChild(root, DIR, true))?.id;
  if (!dir) return null;
  const hit = await findChild(dir, OV_FILE, false);
  if (hit) return hit.id;
  if (!create) return null;
  return (await uploadFile(dir, OV_FILE, Buffer.from("{}"), "application/json")).id;
}
export async function listOverrides(): Promise<Record<string, Override>> {
  if (ovCache && Date.now() - ovCache.at < 20_000) return ovCache.map;
  let map: Record<string, Override> = {};
  try {
    const id = await ovId(false);
    if (id) {
      const j = JSON.parse(await readText(id));
      if (j && typeof j === "object" && !Array.isArray(j)) map = j;
    }
  } catch {
    map = ovCache?.map ?? {};
  }
  ovCache = { at: Date.now(), map };
  return map;
}
export async function setOverride(key: string, v: Override | null) {
  const map = { ...(await listOverrides()) };
  if (v) map[key] = v;
  else delete map[key];
  const id = (await ovId(true))!;
  await updateFile(id, Buffer.from(JSON.stringify(map)), "application/json");
  ovCache = { at: Date.now(), map };
}

export async function removeProgram(id: string): Promise<boolean> {
  const list = await listPrograms();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return false;
  await save(next);
  return true;
}

export function driveFolderId(url: string): string | null {
  const s = String(url ?? "").trim();
  const m = s.match(/\/folders\/([\w-]{10,})/) ?? s.match(/[?&]id=([\w-]{10,})/) ?? (/^[\w-]{20,}$/.test(s) ? [s, s] : null);
  return m ? m[1] : null;
}
export function sheetIdFromUrl(url: string): string | null {
  const s = String(url ?? "").trim();
  const m = s.match(/\/spreadsheets\/d\/([\w-]{20,})/) ?? (/^[\w-]{30,}$/.test(s) ? [s, s] : null);
  return m ? m[1] : null;
}

/** 드라이브 폴더 링크 → 아카이브 루트 기준 경로(예: 「4. 전문가 섭외비/NEST」). 루트 밖이면 오류. */
export async function archivePathOf(folderId: string): Promise<string> {
  const root = archiveRootId();
  const names: string[] = [];
  let cur = folderId;
  for (let i = 0; i < 9; i++) {
    if (cur === root) {
      if (!names.length) throw new Error("아카이브 루트 폴더가 아니라 그 아래의 폴더 링크를 넣어 주세요.");
      return names.reverse().map((n) => cleanName(n)).join("/");
    }
    const m = await fileMeta(cur);
    names.push(m.name);
    const parent = m.parents?.[0];
    if (!parent) break;
    cur = parent;
  }
  throw new Error("이 폴더가 아카이브 루트 폴더 안에 있지 않습니다. 서비스 계정이 접근하는 아카이브 루트 아래 폴더의 링크를 넣어 주세요.");
}
