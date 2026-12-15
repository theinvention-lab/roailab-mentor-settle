/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { signToken } from "@/lib/ticket";
import { loadFormConfig, type FormCfg } from "@/lib/formlink";
import { DriveSetupError, archiveRootId, cleanName, driveConfigured, ensurePath, fileExists, startResumable } from "@/lib/gdrive";
import { MAX_FILE, MAX_FILES, checkAnswers, checkFields, failJson, rateLimited, type Question } from "@/lib/submit-common";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const stamp = () => {
  const d = new Date(Date.now() + 9 * 3600_000).toISOString();
  return d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) + "-" + d.slice(11, 13) + d.slice(14, 16);
};
const withSuffix = (name: string) => {
  const i = name.lastIndexOf(".");
  return i > 0 ? `${name.slice(0, i)}_재제출${stamp()}${name.slice(i)}` : `${name}_재제출${stamp()}`;
};

// 1단계: 링크·입력값을 확인하고 인별 폴더와 파일별 업로드 세션을 만든다. (로그인 없이 호출됨 — 링크 서명이 인증)
export async function POST(request: Request) {
  if (rateLimited(request)) return failJson(429, "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.");
  let b: any;
  try {
    b = await request.json();
  } catch {
    return failJson(400, "잘못된 요청입니다");
  }
  let cfg: FormCfg | null = null;
  try {
    cfg = await loadFormConfig(String(b?.token ?? ""));
  } catch {
    return failJson(503, "접수 준비가 되지 않았습니다. 담당자에게 문의해 주세요.");
  }
  if (!cfg) return failJson(403, "유효하지 않은 제출 링크입니다. 담당자에게 새 링크를 요청해 주세요.");
  if (!driveConfigured()) return failJson(503, "접수 준비가 되지 않았습니다. 담당자에게 문의해 주세요.");

  try {
    const f = checkFields(b, cfg.fields);
    const qs: Question[] = cfg.form.items.filter((x) => x.type === "text" || x.type === "long" || x.type === "choice").map((x) => ({ id: x.id, type: x.type as Question["type"], label: x.label, required: x.required, options: x.options }));
    checkAnswers(b, qs);
    if (b?.consent !== true) throw new Error("개인정보 수집·이용에 동의해 주세요");

    const req: { prop: string; name: string; size: number; type: string }[] = (Array.isArray(b?.files) ? b.files : []).map((x: any) => ({
      prop: String(x?.prop ?? ""),
      name: String(x?.name ?? ""),
      size: Number(x?.size) || 0,
      type: String(x?.type ?? ""),
    }));
    if (req.length > MAX_FILES) throw new Error(`파일은 ${MAX_FILES}개까지 올릴 수 있습니다`);
    for (const it of cfg.form.items) if (it.type === "file" && it.required && !req.some((x) => x.prop === it.prop)) throw new Error(`「${it.label}」 파일을 올려 주세요`);
    for (const x of req) {
      if (!cfg.docs.includes(x.prop)) throw new Error("받지 않는 서류가 포함되어 있습니다");
      if (x.size < 1) throw new Error(`「${x.name}」 파일이 비어 있습니다`);
      if (x.size > MAX_FILE) throw new Error(`「${x.name}」 파일이 20MB를 넘습니다`);
    }

    const folder = await ensurePath(archiveRootId(), [...cfg.path, f.person]);
    const uploads: { prop: string; name: string; size: number; token: string }[] = [];
    const subFiles: { prop: string; name: string; size: number }[] = [];
    const used = new Set<string>();
    for (const x of req) {
      let name = cleanName(`${x.prop}_${x.name || "파일"}`, 180) || cleanName(x.prop);
      if (used.has(name) || (await fileExists(folder.id, name))) name = withSuffix(name);
      used.add(name);
      const session = await startResumable(folder.id, name, x.type, x.size);
      uploads.push({ prop: x.prop, name, size: x.size, token: signToken({ typ: "file", session, size: x.size, exp: Date.now() + 3600_000 }) });
      subFiles.push({ prop: x.prop, name, size: x.size });
    }
    const sub = signToken({ typ: "sub", fields: cfg.fields, qs, label: cfg.label, folderId: folder.id, folderUrl: folder.webViewLink ?? "", person: f.person, files: subFiles, exp: Date.now() + 3600_000 });
    return NextResponse.json({ sub, uploads });
  } catch (e: any) {
    if (e instanceof DriveSetupError) return failJson(503, "저장소 연결에 문제가 있습니다. 담당자에게 문의해 주세요.");
    return failJson(400, String(e?.message ?? e).slice(0, 200));
  }
}
