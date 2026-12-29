import { ensure } from "./input";
import { factKinds } from "./product-facts";
import { recordPage } from "./page-changes";
import type { Studio } from "./studio";
import { Parser } from "htmlparser2";
import { readPublicText } from "./feeds";

const skip = new Set(["head", "script", "style", "template", "noscript", "nav", "footer", "form", "svg", "iframe"]);
const block = new Set(["h1", "h2", "h3", "h4", "p", "li", "br", "div", "section", "article", "main", "blockquote", "tr"]);

// 문서에서 글자만 뽑는다. 페이지를 실행하거나 링크, 이미지, 스크립트를 추가로 요청하지 않는다.
export function pageCandidates(html: string) {
  // 일반 문장 수가 많아도 문서 하단의 가격과 출시 안내를 확인한다.
  const candidates = new Set<string>();
  let size = 0;
  let line = "", hidden = 0;
  function flush() {
    const text = line.replace(/\s+/g, " ").trim().slice(0, 500).trimEnd();
    if (text && !candidates.has(text) && ((candidates.size < 20 && text.length >= 8) || factKinds(text).length)) {
      // 일부만 저장하면 다음 비교에서 잘린 문장을 삭제로 오인한다.
      size += text.length;
      ensure(size <= 100_000 && candidates.size < 1000, "비교할 문장이 너무 많습니다. 기능이나 가격을 소개하는 짧은 페이지를 등록해 주세요.");
      candidates.add(text);
    }
    line = "";
  }
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (hidden || skip.has(tag) || "hidden" in attrs || attrs["aria-hidden"] === "true") hidden++;
      else if (block.has(tag)) flush();
      else if (tag === "td" || tag === "th") line += " ";
    },
    ontext(text) {
      if (!hidden && line.length < 2000) line += text;
    },
    onclosetag(tag) {
      if (hidden) hidden--;
      else if (block.has(tag)) flush();
    },
  });
  parser.end(html);
  flush();
  return [...candidates];
}

export async function readMaterials(url: string) {
  return pageCandidates(await readPublicText(url, true));
}

export async function refreshPage(s: Studio, url: string | null) {
  const page = s.servicePage;
  if (!page?.watching || !url || page.url !== url) return;
  try {
    if (recordPage(s, url, await readMaterials(url))) return;
  } catch {
    // 마지막으로 읽은 값과 검토 중인 제안은 그대로 둔다.
  }
  page.failed = true;
}
