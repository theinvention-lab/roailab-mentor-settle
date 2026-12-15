/* eslint-disable @typescript-eslint/no-explicit-any */
import { listOverrides, listPrograms } from "@/lib/programs";

// 예산 페이지가 다루는 프로그램과 노션 정산 DB
export type ProgCfg = { name: string; ds: string; title: string; date: string; cat: string; notion: string; custom?: boolean; ignore?: string[] /* 내역(제목)에 이 단어가 들어 있으면 예산 목록에서 통째로 제외 */ };
export const BUILTIN: Record<string, ProgCfg> = {
  nest: { name: "NEST", ds: "3814e5df-7ee1-8130-b4e1-000b6eafdcf1", title: "내역", date: "이체 예정일자", cat: "선택", notion: "https://app.notion.com/p/35a4e5df7ee180528712ceabc0ce4ce3" },
  cheongjin: { name: "청진기", ds: "3354e5df-7ee1-80a4-8e6a-000b08329abb", title: "내역", date: "이체 예정일자", cat: "", notion: "https://app.notion.com/p/3354e5df7ee18061b42bfd71a6490e0e", ignore: ["부가세"] },
  gangnam: { name: "강남구청", ds: "3814e5df-7ee1-8143-81c9-000b3056f76e", title: "세부내역", date: "이체 예정 일자", cat: "보조세목", notion: "https://app.notion.com/p/3584e5df7ee1804d87dfd7312c4bf8f6" },
};

export type BudgetRow = {
  id: string;
  url: string;
  name: string;
  status: string;
  vendor: string;
  kind: string;
  cat: string;
  bank: string;
  method: string;
  date: string;
  supply: number;
  vat: number;
  ptx: boolean;
};

const pick = (o: Record<string, any>, ...prefix: string[]) => {
  for (const k of Object.keys(o)) if (prefix.some((p) => k.startsWith(p))) return o[k];
  return "";
};
const num = (v: any) => (typeof v === "number" && isFinite(v) ? v : 0);

export function toBudgetRow(flat: Record<string, any>, c: ProgCfg): BudgetRow {
  const kind = String(flat["처리방법"] ?? "");
  return {
    id: flat.id,
    url: flat.url,
    name: String(flat[c.title] ?? ""),
    status: String(flat["상태"] ?? ""),
    vendor: String(pick(flat, "거래처")),
    kind,
    cat: c.cat ? String(flat[c.cat] ?? "") : "",
    bank: String(flat["은행"] ?? ""),
    method: String(flat["결제방법"] ?? ""),
    date: c.date ? String(flat[c.date] ?? "").slice(0, 10) : "",
    supply: num(flat["공급가액(원가)"]),
    vat: num(flat["부가세"]),
    ptx: !!flat["PTX 지급"],
  };
}

/** 기본 프로그램 + 화면에서 추가한 프로그램 */
export async function allPrograms(): Promise<Record<string, ProgCfg>> {
  const out: Record<string, ProgCfg> = { ...BUILTIN };
  // 관리자 페이지에서 바꾼 기본 프로그램의 노션 연결
  const ov = await listOverrides().catch(() => ({}) as Record<string, any>);
  for (const k of Object.keys(out)) if (ov[k]?.ds) out[k] = { ...out[k], ds: ov[k].ds, title: ov[k].titleProp, date: ov[k].dateProp, cat: ov[k].catProp, notion: ov[k].notionUrl };
  for (const p of await listPrograms()) out[p.id] = { name: p.name, ds: p.ds, title: p.titleProp, date: p.dateProp, cat: p.catProp, notion: p.notionUrl, custom: true };
  return out;
}
