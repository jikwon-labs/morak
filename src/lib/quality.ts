import { z } from "zod";
import type { AiRequest } from "./quota";
import { generateText } from "./ai-text";
import { ensure } from "./input";
import { insights } from "./planner";
import { kindLabel, type Brand, type Studio } from "./studio";

export type Suggestion = {
  original: string;
  replacement: string;
  reason: string;
  disclosure?: boolean;
};

const correction = z.object({
  original: z.string().min(1).max(120),
  replacement: z.string().min(1).max(120),
  reason: z.enum(["맞춤법", "띄어쓰기", "오타"]),
});
const plan = z.object({
  text: z.string().trim().min(1).max(1800),
  source: z.int().nonnegative(),
});

async function json(prompt: string, data: unknown, ai?: AiRequest) {
  const raw = await generateText(prompt, data, ai);
  ensure(typeof raw === "string", "AI 연결 설정을 확인해 주세요.");
  return JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")) as unknown;
}

export async function draftStrategies(brand: Brand, s: Studio, ai?: AiRequest) {
  const { name, features, mood } = brand;
  const metrics = insights(s).flatMap(({ channel, groups }) => groups.slice(0, 10).map((g) =>
    channel + " · " + kindLabel(g.kind) + " " + g.count + "건의 72시간 중앙값 · 조회 " + g.views + "회, 답글·댓글 " + g.replies + "개",
  ));
  const sources = metrics.length ? metrics : ["72시간 성과가 없어 서비스 소개를 바탕으로 제안합니다. " + features.slice(0, 120)];
  const response = await json(
    `다음 달 전략을 기능 이해, 대화 유도, 사이트 방문 순으로 하나씩 만듭니다. 전략 하나는 서식 없는 짧은 문장 세 개입니다. 첫 문장에는 어떤 글을 올릴지, 둘째 문장에는 그 글의 첫 문장을 어떻게 쓸지, 셋째 문장에는 올린 뒤 무엇을 볼지 적습니다. 다른 서비스로 쓰면 '영수증 한 장을 올려 지출이 적히기까지의 화면을 차례로 보여 줍니다. 첫 문장은 '영수증을 찍으면 금액이 먼저 적힙니다.'로 씁니다. 저장 수를 봅니다.'입니다. 문장마다 할 일을 하나만 담고, 읽을 사람은 글의 내용만으로 알기 어려울 때만 적습니다. 세 전략은 올리는 글의 종류와 문장의 시작이 서로 다릅니다. 아직 확인하지 않은 가설이라는 설명은 화면에 따로 나오므로 본문에 쓰지 않고, 효과가 있을 것이라고 단정하지도 않습니다. 숫자는 본문에 적지 마세요. 올릴 글과 첫 문장은 name과 features에 적힌 것만으로 쓰고, 제품에 없는 기능, 사용자 이야기, 지원 기기를 만들지 마세요. 첫 문장 예시는 과장이나 말장난 없이 바로 올릴 수 있게 적습니다. 본문 안에서는 큰따옴표 대신 작은따옴표를 씁니다. 근거로 쓴 sources의 번호를 source에 넣습니다. 전략마다 항목 하나씩, 모두 세 개가 든 JSON 배열 [{"text":"기능 이해 전략","source":0},{"text":"대화 유도 전략","source":0},{"text":"사이트 방문 전략","source":0}] 형식만 반환합니다. text에는 전략 본문만 적습니다.`,
    { name, features, mood, banned: s.banned, sources: sources.map((text, index) => ({ index, text })) },
    ai,
  );
  const parsed = z.array(plan).length(3).safeParse(response);
  ensure(parsed.success, "전략 세 개를 만들지 못했습니다. 다시 시도해 주세요.");
  const plans = parsed.data;
  ensure(new Set(plans.map((p) => p.text)).size === 3 && plans.every((p) => sources[p.source]),
    "전략 내용이나 근거를 확인할 수 없습니다. 다시 시도해 주세요.");
  return plans.map((p) => ({ text: p.text, reason: sources[p.source] }));
}

// 공정위 추천·보증 심사지침 Ⅴ.6. 실제 대가가 있었는지는 작성자가 판단한다.
export function disclosure(text: string): Suggestion[] {
  const first = text.trimStart().split("\n")[0];
  if (!first || /^(?:\[|#)?(?:유료\s*)?(?:광고|협찬)/.test(first) ||
      !/협찬|원고료|체험단|제공\s?받|지원\s?받|제휴\s?링크|#(?:ad|sponsored)\b/i.test(text)) return [];
  return [{
    original: first,
    replacement: "[광고] " + first,
    reason: "대가를 받고 추천하는 글이라면 독자가 바로 알 수 있도록 글 앞에 표시해 보세요.",
    disclosure: true,
  }];
}

export async function spelling(text: string, ai?: AiRequest) {
  const raw = await json(
    '한글 맞춤법, 띄어쓰기, 오타만 검사합니다. 광고나 법률 평가는 하지 않습니다. 고유명사, 숫자, 링크, 해시태그, 표현과 의미를 유지하세요. 원문에 한 번만 등장하는 짧은 구절 단위로 고칩니다. JSON 배열 [{"original":"원문","replacement":"교정문","reason":"맞춤법"}]만 반환합니다. reason은 맞춤법, 띄어쓰기, 오타 중 하나입니다. 최대 12개, 없으면 []입니다.',
    { text },
    ai,
  );
  const suggestions = z.array(correction).max(12).parse(raw);
  return suggestions.filter(({ original, replacement }, index) =>
    original !== replacement && text.includes(original) && text.indexOf(original) === text.lastIndexOf(original) &&
    suggestions.findIndex((s) => s.original === original) === index &&
    /^[가-힣ㄱ-ㅎㅏ-ㅣ ]+$/.test(original + replacement) && original.trim() && replacement.trim() &&
    Math.abs(original.length - replacement.length) <= 8,
  );
}
