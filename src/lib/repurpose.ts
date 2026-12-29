import { z } from "zod";
import { generateText } from "./ai-text";
import { ensure } from "./input";
import { openSlot } from "./planner";
import { postLength, type Channel } from "./post-check";
import { noteAnchor, promotion } from "./promotion";
import type { AiRequest } from "./quota";
import { joinShortLines, voice } from "./voice";
import { keepsFacts } from "./rewrite-check";
import { addDays, dateOf, joinParts, sentences, type Brand, type Note, type Part, type Post, type Studio } from "./studio";

export const maxParts = 10;
// 카드 한 장은 한눈에 읽을 분량으로 나눈다. 연속 글은 직접 고칠 여유를 두고 스레드 한도 500자보다 짧게 만든다.
const limits: Record<Channel, number> = { 스레드: 450, 인스타그램: 150 };
const flat = (text: string) => text.replace(/\s+/g, " ").trim();

/** 피드로 들어온 소재는 근거에 원문 주소가 있다. */
export const sourceLink = (n: Note) => n.link || (/^https?:\/\/\S+$/.test(n.reason) ? n.reason : undefined);

export const quotesSource = (source: string, quote: string) => flat(source).includes(flat(quote));

/** 문장 경계에서 자른 앞부분. 첫 문장부터 한도를 넘으면 빈 문자열. */
function opening(text: string, channel: Channel) {
  let end = 0;
  for (const { index } of text.matchAll(/(?<=[.!?。！？])(?=\s)|(?=\n)|$/g))
    if (postLength(channel, text.slice(0, index)) <= limits[channel]) end = index;
  return text.slice(0, end).trim();
}

/** AI가 연결되기 전에는 문단마다 앞 문장을 원문 그대로 옮긴다. */
export function extractParts(source: string, channel: Channel) {
  const paragraphs = source.trim().split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean);
  const blocks: string[] = [];
  // 마침표 없는 짧은 줄은 제목으로 보고 다음 문단에 붙인다. 짧은 문단이 이어지거나 글이 끝나면 그대로 둔다.
  const heading = (text?: string) => !!text && text.length <= 40 && !/[.!?。！？\n]/.test(text);
  const units = paragraphs.length > 1 ? paragraphs : sentences(source.trim());
  for (let i = 0; i < units.length; i++) {
    const titled = paragraphs.length > 1 && heading(units[i]) && i + 1 < units.length && !heading(units[i + 1]);
    blocks.push(titled ? units[i] + "\n\n" + units[++i] : units[i]);
  }
  const all = blocks.map((text) => opening(text.trim(), channel)).filter(Boolean);
  return { parts: all.slice(0, maxParts).map((text): Part => ({ text, quote: text })), omitted: blocks.length - Math.min(all.length, maxParts) };
}

const answer = z.object({
  caption: z.string().trim().max(2000).default(""),
  parts: z.array(z.object({ text: z.string().trim().min(1), quote: z.string().trim().min(5) })).min(2).max(maxParts),
});

async function writeParts(b: Brand, s: Studio, source: string, channel: Channel, ai: AiRequest) {
  const chain = channel === "스레드";
  const raw = await generateText(
    "source의 핵심 내용을 골라 " + (chain
      ? "순서대로 읽는 스레드 연속 글로 나눕니다. 일이 일어난 순서는 source를 그대로 따르고, 첫 글은 그 순서의 처음에 있는 구체적인 일로 시작합니다. 숫자와 결과를 빼지 않습니다. caption은 빈 문자열로 둡니다."
      : "인스타그램 카드뉴스의 장별 문안으로 나눕니다. 첫 장은 주제를 알리고 각 장은 한 가지 내용만 다룹니다. caption에는 카드에 담은 이야기의 핵심을 두세 문장으로 쓰고 해시태그를 3개에서 5개 붙입니다. 카드를 보라고 권하는 문장은 쓰지 않습니다.") +
    ` 2개에서 ${maxParts}개로 나누고 한 개는 ${limits[channel]}자를 넘기지 않습니다. quote에는 그 글의 근거가 된 source의 문장을 한 글자도 바꾸지 않고 옮깁니다. 숫자와 링크는 source에 있는 그대로 씁니다. {"caption":"","parts":[{"text":"","quote":""}]} 형식의 JSON만 반환합니다. text와 caption 안에서는 큰따옴표 대신 작은따옴표를 씁니다.` + voice(b.mood, [channel], s.casual),
    { name: b.name, features: b.features, mood: b.mood, banned: s.banned, memory: s.memory.slice(0, 20).map((m) => m.text), channel, source },
    ai,
  );
  ensure(raw, "AI 응답을 확인하지 못했습니다. 다시 시도해 주세요.");
  let value: unknown;
  try {
    value = JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim());
  } catch {}
  const result = answer.safeParse(value);
  ensure(result.success, "AI 응답을 확인하지 못했습니다. 다시 시도해 주세요.");
  const { caption } = result.data;
  const parts = result.data.parts.map((p) => chain ? { ...p, text: joinShortLines(p.text) } : p);
  ensure(parts.every((p) => postLength(channel, p.text) <= limits[channel]), "나눈 글이 너무 길어 저장하지 않았습니다. 다시 시도해 주세요.");
  ensure(parts.every((p) => quotesSource(source, p.quote)), "원문에 없는 문장을 인용해 저장하지 않았습니다. 다시 시도해 주세요.");
  ensure(keepsFacts("", [source, b.name, b.features].join("\n"), [caption, joinParts(parts)].join("\n\n")),
    "원문에 없는 숫자·금액·링크가 있어 저장하지 않았습니다. 다시 시도해 주세요.");
  return { caption, parts };
}

/** 소재함의 긴 글 하나를 스레드 연속 글이나 카드뉴스 문안 초안으로 바꾼다. */
export async function repurpose(b: Brand, s: Studio, material: Note, channel: Channel, author: string, ai?: AiRequest): Promise<Post> {
  ensure(!promotion(material.text, noteAnchor(material)), "행사 모집 글은 '초안 만들기'로 만들어 주세요. 행사 일정에 맞춰 게시일을 정합니다.");
  const source = material.text;
  const plain = ai ? undefined : extractParts(source, channel);
  const { caption, parts } = plain ? { caption: "", parts: plain.parts } : await writeParts(b, s, source, channel, ai!);
  ensure(parts.length > 1, "나눌 내용이 부족합니다. 소재에 블로그 글이나 개발 일지를 문단별로 넣어 주세요.");
  const chain = channel === "스레드";
  const text = chain ? joinParts(parts) : caption || sentences(parts[0].text)[0].trim();
  ensure(!s.posts.some((p) => p.text === text || p.history.includes(text)), "같은 내용의 글이 이미 있습니다. 초안과 지난 게시물을 확인해 주세요.");
  return {
    ...openSlot(s, { channel, date: addDays(dateOf(), 1), time: String(s.start).padStart(2, "0") + ":00" }),
    id: crypto.randomUUID(), status: "초안", author, kind: chain ? "연속 글" : "카드뉴스", text, parts,
    source, link: sourceLink(material), noteId: material.id,
    why: (chain ? "긴 글을 연속 글 " + parts.length + "개로" : "긴 글을 카드뉴스 문안 " + parts.length + "장으로") + " 나눴습니다." +
      (plain ? " AI 연결 전이라 문단의 앞 문장을 그대로 옮겼습니다." : "") +
      (plain?.omitted ? " 길거나 뒤쪽에 있는 내용 " + plain.omitted + "개는 넣지 않았습니다." : ""),
    history: [], revision: 0, image: material.image, alt: "", ai: false,
  };
}
