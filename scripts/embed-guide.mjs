// src/guide/guide.html → src/guide/html.generated.ts (서버리스에서 파일 추적 없이 쓰기 위해 문자열로 내장)
import { readFileSync, writeFileSync } from "node:fs";
const html = readFileSync(new URL("../src/guide/guide.html", import.meta.url), "utf8");
writeFileSync(
  new URL("../src/guide/html.generated.ts", import.meta.url),
  "// 자동 생성: npm run embed (scripts/embed-guide.mjs)\nexport const GUIDE_HTML = " + JSON.stringify(html) + ";\n"
);
console.log("embedded", html.length, "chars");
