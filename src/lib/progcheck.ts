/* eslint-disable @typescript-eslint/no-explicit-any */
import zlib from "zlib";
import { fileMeta, serviceAccountEmail } from "@/lib/gdrive";
import { notionGet, pageDocs, queryAll } from "@/lib/notion";
import { driveFolderId } from "@/lib/programs";
import type { Program } from "@/lib/programs";
import type { ProgCfg } from "@/lib/budget";

// 프로그램 연결 점검: 노션 · 내역 페이지 구성 · 드라이브 · 집계 시트를 차례로 확인하고, 안 되는 것은 해결 방법을 알려 준다.
export type CheckItem = { key: string; label: string; level: "ok" | "warn" | "fail" | "info"; detail: string; fix?: string };

function xlsxSheetNames(buf: Buffer): string[] {
  const e = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (e < 0) return [];
  const count = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), lho = buf.readUInt32LE(p + 42);
    if (buf.toString("utf8", p + 46, p + 46 + nlen) === "xl/workbook.xml") {
      const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
      const raw = buf.subarray(start, start + csize);
      const xml = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
      return Array.from(xml.matchAll(/<sheet [^>]*?name="([^"]*)"/g)).map((m) => m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"'));
    }
    p += 46 + nlen + elen + clen;
  }
  return [];
}

export async function runChecks(cfg: ProgCfg, prog: Program | undefined, token: string): Promise<CheckItem[]> {
  const out: CheckItem[] = [];
  const sa = serviceAccountEmail();
  const shareFix = (what: string) => `${what}을(를) 서비스 계정${sa ? ` ${sa}` : ""}에 「뷰어」 이상으로 공유해 주세요.`;

  // 1) 노션 정산 DB
  let pages: any[] = [];
  const info = await notionGet(`/data_sources/${cfg.ds}`, token);
  if (!info) {
    out.push({ key: "notion", label: "노션 정산 DB", level: "fail", detail: "DB를 읽지 못했습니다.", fix: "화면 오른쪽 아래 「노션 연결」을 다시 누르고, 허락할 페이지 선택에서 이 DB가 든 페이지를 체크하세요." });
    return out;
  }
  const props: Record<string, any> = info.properties ?? {};
  const missing = [cfg.title, cfg.date, cfg.cat, "상태", "공급가액(원가)", "부가세", "처리방법"].filter((n) => n && !props[n]);
  pages = await queryAll(cfg.ds, token, {}, 1);
  const noKind = pages.filter((p) => !(p.properties?.["처리방법"]?.select?.name)).length;
  out.push({
    key: "notion",
    label: "노션 정산 DB",
    level: missing.length ? "warn" : "ok",
    detail: `${pages.length >= 100 ? "100건 이상" : pages.length + "건"} 읽음${missing.length ? ` · 없는 속성: ${missing.join(", ")}` : ""}`,
    fix: missing.length ? "NEST와 속성 이름이 같아야 예산 표가 제대로 나옵니다. 노션에서 속성 이름을 맞춰 주세요." : undefined,
  });
  if (pages.length && noKind)
    out.push({ key: "kind", label: "처리방법", level: "info", detail: `처리방법이 비어 있는 내역 ${noKind}건`, fix: "처리방법(세금계산서·사업소득 등)을 채우면 서류 구분이 정확해집니다." });

  // 2) 내역 페이지 구성(최근 6건): 드라이브 폴더 북마크 + 증빙자료 표
  const sample = pages.slice().sort((a, b) => String(b.created_time).localeCompare(String(a.created_time))).slice(0, 6);
  if (sample.length) {
    const evs = [];
    for (let i = 0; i < sample.length; i += 2) evs.push(...(await Promise.all(sample.slice(i, i + 2).map((p) => pageDocs(p.id, token, 0)))));
    const withFolder = evs.filter((e) => e.folder).length, withDocs = evs.filter((e) => e.docs).length, n = evs.length;
    const lv = (k: number) => (k === n ? "ok" : "warn");
    out.push({ key: "bookmark", label: "내역 페이지 드라이브 폴더 북마크", level: lv(withFolder), detail: `최근 ${n}건 중 ${withFolder}건`, fix: withFolder < n ? "내역 페이지 맨 위에 예산시트용 구글 드라이브 폴더를 북마크로 붙여 주세요." : undefined });
    out.push({ key: "docs", label: "내역 페이지 증빙자료 표", level: lv(withDocs), detail: `최근 ${n}건 중 ${withDocs}건`, fix: withDocs < n ? "내역 페이지 안에 「증빙자료」 표(증빙자료명, 진행여부 체크박스)를 넣어 주세요. 템플릿에 넣어 두면 새 내역마다 자동으로 생깁니다." : undefined });
    const folders = Array.from(new Set(evs.map((e) => driveFolderId(e.folder)).filter((x): x is string => !!x)));
    if (folders.length) {
      let ok = 0;
      for (const f of folders) {
        try {
          await fileMeta(f);
          ok++;
        } catch {
          /* 접근 불가 */
        }
      }
      out.push({ key: "bfolder", label: "예산시트 드라이브 폴더 접근", level: ok === folders.length ? "ok" : "warn", detail: `${folders.length}개 중 ${ok}개를 읽을 수 있음`, fix: ok < folders.length ? shareFix("예산시트 폴더(상위 폴더 하나로 충분)") + " 서류 대조 기능에 필요합니다." : undefined });
    }
  } else out.push({ key: "bookmark", label: "내역 페이지 구성", level: "info", detail: "아직 내역이 없어 확인할 페이지가 없습니다." });

  if (!prog) return out;

  // 3) 서류 아카이브 폴더
  const fid = driveFolderId(prog.driveUrl);
  try {
    if (!fid) throw new Error("x");
    const m = await fileMeta(fid);
    out.push({ key: "archive", label: "서류 아카이브 폴더", level: "ok", detail: `「${m.name}」 접근 가능 · 경로 ${prog.archivePath}` });
  } catch {
    out.push({ key: "archive", label: "서류 아카이브 폴더", level: "fail", detail: "폴더를 읽지 못했습니다.", fix: shareFix("아카이브 폴더") });
  }

  // 4) 멘토링 횟수 집계 시트
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${prog.sheetId}/export?format=xlsx`, { redirect: "follow", cache: "no-store" });
    const ct = r.headers.get("content-type") ?? "";
    if (!r.ok || ct.includes("text/html")) throw new Error("access");
    const names = xlsxSheetNames(Buffer.from(await r.arrayBuffer()));
    const has = names.some((n) => n.replace(/\s/g, "").includes("총괄"));
    out.push({ key: "sheet", label: "멘토링 횟수 집계 시트", level: has ? "ok" : "warn", detail: has ? `읽기 가능 · 「총괄」 탭 확인 (${names.length}개 탭)` : `읽기는 되지만 「총괄」 탭이 없습니다 (탭: ${names.slice(0, 5).join(", ") || "확인 불가"})`, fix: has ? undefined : "「프로그램별 멘토링 횟수 종합」과 같은 형식(총괄 탭, 「프로그램명」 머리글)이어야 횟수가 맞게 나옵니다." });
  } catch {
    out.push({ key: "sheet", label: "멘토링 횟수 집계 시트", level: "fail", detail: "시트를 읽지 못했습니다.", fix: "시트를 「링크가 있는 모든 사용자(뷰어)」로 공유해 주세요." });
  }
  return out;
}
