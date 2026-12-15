/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { verifyToken } from "@/lib/ticket";
import { fileMeta, uploadFile } from "@/lib/gdrive";
import { SUB_DS, checkAnswers, checkFields, failJson, type FieldCheck, type Question } from "@/lib/submit-common";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// 3단계: 올라간 파일이 약속한 폴더에 있는지 확인하고, 노션 제출 DB에 행을 만든다.
export async function POST(request: Request) {
  let b: any;
  try {
    b = await request.json();
  } catch {
    return failJson(400, "잘못된 요청입니다");
  }
  const sub = verifyToken<{ fields?: FieldCheck; qs?: Question[]; label: string; folderId: string; folderUrl: string; person: string; files: { prop: string; name: string; size: number }[] }>(String(b?.sub ?? ""), "sub");
  if (!sub) return failJson(403, "접수 시간이 지났습니다. 처음부터 다시 제출해 주세요.");
  const notion = process.env.NOTION_TOKEN?.trim(); // 없으면 입력값을 Drive 폴더의 제출정보 파일로 남긴다

  const opts = { rrn: sub.fields?.rrn !== false, account: sub.fields?.account !== false, rrnReq: sub.fields?.rrnReq, accountReq: sub.fields?.accountReq };
  let f;
  let answers: { label: string; value: string }[] = [];
  try {
    f = checkFields({ ...b, name: sub.person }, opts);
    answers = checkAnswers(b, sub.qs ?? []);
  } catch (e: any) {
    return failJson(400, String(e?.message ?? e));
  }

  try {
    const ids: Record<string, string> = {};
    for (const x of Array.isArray(b?.files) ? b.files : []) ids[String(x?.prop) + "\u0000" + String(x?.name)] = String(x?.id ?? "");
    const byProp: Record<string, { name: string; url: string }[]> = {};
    for (const want of sub.files) {
      const id = ids[want.prop + "\u0000" + want.name];
      if (!id) throw new Error(`「${want.name}」 업로드가 확인되지 않았습니다`);
      const m = await fileMeta(id);
      if (!m.parents?.includes(sub.folderId) || m.name !== want.name || Number(m.size) !== want.size) throw new Error(`「${want.name}」 업로드가 확인되지 않았습니다`);
      (byProp[want.prop] ??= []).push({ name: want.name.slice(0, 100), url: m.webViewLink ?? `https://drive.google.com/file/d/${id}/view` });
    }

    if (!notion) {
      const kst = new Date(Date.now() + 9 * 3600_000).toISOString();
      const lines = [
        `사업: ${sub.label}`,
        `제출자 성명: ${sub.person}`,
        ...(f.rrn ? [`주민번호: ${f.rrn}`] : []),
        ...(f.account ? [`계좌번호: ${f.account}`] : []),
        ...answers.map((a) => `${a.label}: ${a.value.replace(/\n/g, " / ")}`),
        `제출 시각(KST): ${kst.slice(0, 10)} ${kst.slice(11, 16)}`,
        "",
        "제출 파일",
        ...sub.files.map((x) => `- ${x.prop}: ${x.name}`),
      ];
      const stamp = kst.slice(2, 4) + kst.slice(5, 7) + kst.slice(8, 10) + "-" + kst.slice(11, 13) + kst.slice(14, 16);
      await uploadFile(sub.folderId, `제출정보_${stamp}.txt`, Buffer.from(lines.join("\n") + "\n", "utf8"), "text/plain; charset=utf-8");
      return NextResponse.json({ ok: true });
    }

    const rt = (s: string) => ({ rich_text: [{ text: { content: s } }] });
    const properties: Record<string, unknown> = {
      "제출자 성명": { title: [{ text: { content: sub.person } }] },
      ...(f.rrn ? { "주민번호": rt(f.rrn) } : {}),
      ...(f.account ? { "계좌번호": rt(f.account) } : {}),
      "사업": { select: { name: sub.label } },
      "검토 상태": { select: { name: "제출됨" } },
    };
    for (const [prop, list] of Object.entries(byProp)) properties[prop] = { files: list.map((x) => ({ name: x.name, type: "external", external: { url: x.url } })) };

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: { Authorization: `Bearer ${notion}`, "Notion-Version": "2025-09-03", "Content-Type": "application/json" },
      body: JSON.stringify({
        parent: { type: "data_source_id", data_source_id: SUB_DS },
        properties,
        children: [
          ...(sub.folderUrl ? [{ object: "block", type: "paragraph", paragraph: { rich_text: [{ text: { content: "Drive 폴더: " + sub.folderUrl, link: { url: sub.folderUrl } } }] } }] : []),
          ...answers.map((a) => ({ object: "block", type: "paragraph", paragraph: { rich_text: [{ text: { content: `${a.label}: ${a.value}`.slice(0, 1900) } }] } })),
        ],
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.json())?.message ?? "";
      } catch {
        /* ignore */
      }
      console.error("notion create failed", res.status, detail);
      return NextResponse.json({ code: "record_failed", message: "서류는 저장됐지만 접수 기록을 남기지 못했습니다. 담당자에게 제출 사실을 알려 주세요." }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return failJson(400, String(e?.message ?? e).slice(0, 200));
  }
}
