/* eslint-disable @typescript-eslint/no-explicit-any */
const API = "https://api.notion.com/v1";
const VERSION = "2025-09-03";

export class NotionSetupError extends Error {}

export async function queryAll(dataSourceId: string, token: string, extra: Record<string, unknown> = {}, maxPages = 30): Promise<any[]> {
  const pages: any[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const res = await fetch(`${API}/data_sources/${dataSourceId}/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": VERSION, "Content-Type": "application/json" },
      body: JSON.stringify({ page_size: 100, ...extra, ...(cursor ? { start_cursor: cursor } : {}) }),
      cache: "no-store",
    });
    if (!res.ok) {
      let code = "";
      try {
        code = (await res.json())?.code ?? "";
      } catch {
        /* ignore */
      }
      if (res.status === 401) throw new NotionSetupError("노션 연결이 만료되었거나 올바르지 않습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 다시 눌러 주세요.");
      if (res.status === 404 || code === "object_not_found")
        throw new NotionSetupError("노션 DB를 찾지 못했습니다. 「노션 연결」을 다시 누르고, 허락할 페이지 선택 화면에서 이 DB가 들어 있는 페이지를 체크하세요.");
      throw new Error(`노션 조회 실패 (${res.status}${code ? " " + code : ""})`);
    }
    const j = await res.json();
    pages.push(...(j.results ?? []));
    if (!j.has_more || !j.next_cursor) break;
    cursor = j.next_cursor;
  }
  return pages;
}

const text = (arr: any) => (Array.isArray(arr) ? arr.map((t: any) => t?.plain_text ?? "").join("") : "");

/** 노션 속성 하나 → 보드가 기대하는 단순 값 */
export function flatProp(p: any): any {
  if (!p) return "";
  switch (p.type) {
    case "title": return text(p.title);
    case "rich_text": return text(p.rich_text);
    case "select": return p.select?.name ?? "";
    case "status": return p.status?.name ?? "";
    case "multi_select": return (p.multi_select ?? []).map((x: any) => x.name).join(", ");
    case "number": return p.number ?? "";
    case "date": return p.date?.start ?? "";
    case "checkbox": return !!p.checkbox;
    case "email": return p.email ?? "";
    case "phone_number": return p.phone_number ?? "";
    case "url": return p.url ?? "";
    case "files": return (p.files ?? []).map((f: any) => ({ name: f.name, url: f.file?.url ?? f.external?.url ?? "" }));
    case "people": return (p.people ?? []).map((x: any) => x.name ?? "").join(", ");
    case "formula": return flatProp({ type: p.formula?.type, [p.formula?.type]: p.formula?.[p.formula?.type] });
    case "string": return p.string ?? "";
    case "created_time": return p.created_time ?? "";
    case "last_edited_time": return p.last_edited_time ?? "";
    case "unique_id": return p.unique_id ? `${p.unique_id.prefix ? p.unique_id.prefix + "-" : ""}${p.unique_id.number}` : "";
    default: return "";
  }
}

export function flatPage(page: any): Record<string, any> {
  const o: Record<string, any> = { id: page.id, url: page.url, createdTime: page.created_time };
  for (const [k, v] of Object.entries(page.properties ?? {})) o[k] = flatProp(v);
  return o;
}

/** 정산 리스트 한 행: 보드의 st/d/dt/s/v 모양 */
export function payRow(page: any, titleProp: string, dateProp: string) {
  const p = page.properties ?? {};
  const num = (x: any) => (typeof x?.number === "number" && isFinite(x.number) ? x.number : 0);
  return {
    st: flatProp(p["상태"]),
    d: flatProp(p[titleProp]),
    dt: flatProp(p[dateProp]),
    s: num(p["공급가액(원가)"]),
    v: num(p["부가세"]),
  };
}

async function nreq(method: "GET" | "POST", path: string, token: string, body?: unknown): Promise<any | null> {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": VERSION, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (res.status === 401) throw new NotionSetupError("노션 연결이 만료되었거나 올바르지 않습니다. 화면 오른쪽 아래 「노션 연결」 버튼을 다시 눌러 주세요.");
    if (res.status === 429) {
      const wait = Math.min(Number(res.headers.get("retry-after")) || 1, 4);
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    if (!res.ok) return null;
    return res.json();
  }
  return null;
}

const nget = (path: string, token: string) => nreq("GET", path, token);
export const notionGet = nget;

export type EvDoc = { n: string; ok: boolean; team: string };
export type PageEv = { docs: EvDoc[] | null; folder: string };
const docCache = new Map<string, { at: number; ev: PageEv }>();

/**
 * 정산 내역 페이지 안의 인라인 「증빙자료」 DB를 읽어 서류별 체크(진행여부)를 돌려준다.
 * DB가 없거나 읽을 수 없으면 docs는 null. folder는 페이지 위쪽에 북마크로 붙여 둔 예산시트용 구글 드라이브 폴더 링크.
 */
export async function pageDocs(pageId: string, token: string, ttlMs = 60_000): Promise<PageEv> {
  const hit = docCache.get(pageId);
  if (hit && Date.now() - hit.at < ttlMs) return hit.ev;
  const kids = await nget(`/blocks/${pageId}/children?page_size=100`, token);
  const isDrive = (u: unknown) => typeof u === "string" && /^https:\/\/drive\.google\.com\//.test(u);
  let folder = "";
  for (const b of kids?.results ?? []) {
    const u = b.bookmark?.url ?? b.embed?.url ?? b.link_preview?.url ?? (Array.isArray(b[b.type]?.rich_text) ? b[b.type].rich_text.map((t: any) => t?.href).find(isDrive) : "");
    if (isDrive(u)) {
      folder = u;
      break;
    }
  }
  let out: EvDoc[] | null = null;
  for (const b of (kids?.results ?? []).filter((x: any) => x.type === "child_database")) {
    const db = await nget(`/databases/${b.id}`, token);
    const ds = db?.data_sources?.[0]?.id;
    if (!ds) continue;
    const q = await nreq("POST", `/data_sources/${ds}/query`, token, { page_size: 100 });
    if (!q) continue;
    const rows: EvDoc[] = [];
    for (const pg of q.results ?? []) {
      const props: Record<string, any> = pg.properties ?? {};
      const names = Object.keys(props);
      const t = names.find((n) => props[n].type === "title");
      const cks = names.filter((n) => props[n].type === "checkbox");
      const ck = cks.find((n) => n === "진행여부") ?? cks[0];
      const tm = names.find((n) => n === "담당팀" && props[n].type === "select");
      const name = t ? text(props[t].title) : "";
      if (!name || !ck) continue;
      rows.push({ n: name, ok: !!props[ck].checkbox, team: tm ? (props[tm].select?.name ?? "") : "" });
    }
    if (rows.length) {
      out = rows;
      break;
    }
  }
  const ev = { docs: out, folder };
  docCache.set(pageId, { at: Date.now(), ev });
  return ev;
}

/** 노션 링크 → 32자리 id (마지막 경로 조각의 id) */
export function notionIdFromUrl(url: string): string | null {
  let path = String(url ?? "").trim();
  try {
    path = new URL(path).pathname;
  } catch {
    /* id만 붙여 넣은 경우 */
  }
  const dashed = path.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi);
  if (dashed) return dashed[dashed.length - 1].replace(/-/g, "").toLowerCase();
  const seg = path.split("/").filter(Boolean).pop() ?? "";
  const m = seg.match(/(?:^|-)([0-9a-f]{32})$/i);
  return m ? m[1].toLowerCase() : null;
}

const dash = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

export type DsInfo = { ds: string; title: string; date: string; cat: string; name: string };

/** 링크(DB, 데이터 소스, DB가 든 페이지)에서 정산 DB의 데이터 소스와 속성 이름을 찾는다. */
export async function resolveBudgetDb(url: string, token: string): Promise<DsInfo> {
  const hex = notionIdFromUrl(url);
  if (!hex) throw new NotionSetupError("노션 링크에서 DB 주소를 찾지 못했습니다. 예산시트 DB를 열고 주소를 복사해 주세요.");
  const id = dash(hex);
  let ds: string | null = null;
  const db = await nget(`/databases/${id}`, token);
  if (db?.data_sources?.length) ds = db.data_sources[0].id;
  if (!ds) {
    const d = await nget(`/data_sources/${id}`, token);
    if (d?.properties) ds = d.id;
  }
  if (!ds) {
    const kids = await nget(`/blocks/${id}/children?page_size=100`, token);
    const cd = (kids?.results ?? []).find((b: any) => b.type === "child_database");
    if (cd) {
      const db2 = await nget(`/databases/${cd.id}`, token);
      if (db2?.data_sources?.length) ds = db2.data_sources[0].id;
    }
  }
  if (!ds) throw new NotionSetupError("노션 DB를 찾지 못했습니다. 「노션 연결」에서 이 DB가 든 페이지를 허락했는지 확인하고, DB 링크를 넣어 주세요.");
  const info = await nget(`/data_sources/${ds}`, token);
  const props: Record<string, any> = info?.properties ?? {};
  const names = Object.keys(props);
  const title = names.find((n) => props[n].type === "title");
  if (!title) throw new NotionSetupError("DB의 속성을 읽지 못했습니다.");
  const dates = names.filter((n) => props[n].type === "date");
  const date = dates.find((n) => n.includes("이체")) ?? dates[0] ?? "";
  const sels = names.filter((n) => props[n].type === "select" || props[n].type === "multi_select");
  const cat = sels.find((n) => n === "선택" || n === "보조세목") ?? sels.find((n) => n.includes("세목") || n.includes("비목")) ?? "";
  const missing = ["상태", "공급가액(원가)", "부가세"].filter((n) => !props[n]);
  if (missing.length) throw new NotionSetupError(`NEST와 같은 형식이 아닙니다. 없는 속성: ${missing.join(", ")}`);
  return { ds, title, date, cat, name: text(info?.title) };
}
