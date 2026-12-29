import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { generateText } from "./ai-text";
import { generate, note, remake, rewriteFor } from "./planner";
import type { AiRequest } from "./quota";
import { keepsFacts, links, prices } from "./rewrite-check";
import { initial, type Goal } from "./studio";

vi.mock("./ai-text", () => ({ generateText: vi.fn() }));
const answer = vi.mocked(generateText);
const ai = { brand: "one", user: "user", op: "목적별 다시 쓰기", provider: "claude", revision: "1" } as AiRequest;
const b = { name: "업무 일지", id: "one", features: "하루 기록을 모아요.", mood: null, link_url: null };
const text = "하루 기록을 모아요. 월 3,900원에 쓸 수 있어요. https://example.com/r/a1 에서 확인하세요.";
const rewritten = "퇴근 전에 오늘 한 일을 적어 보세요. 월 3,900원에 쓸 수 있어요. 가입은 https://example.com/r/a1에서 할 수 있어요.";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-22T18:00:00+09:00"));
  answer.mockReset();
});
afterEach(() => vi.useRealTimers());

async function draft(material = text) {
  const s = initial();
  const [original] = await generate(b, s, "user", { material: note("user", "기능 소개", material) });
  return { s, original };
}
const rewrite = async (reply: string | undefined, goal: Goal = "가입") => {
  const made = await draft();
  const before = structuredClone(made.s);
  answer.mockResolvedValue(reply);
  const result = rewriteFor(b, made.s, made.original, goal, "editor", ai);
  await result.catch(() => undefined);
  expect(made.s).toEqual(before);
  return result;
};

test("원본을 보존하고 출처와 첨부를 이어받은 새 초안을 만든다", async () => {
  const { s, original } = await draft();
  const image = "/media/" + crypto.randomUUID();
  Object.assign(original, { image, alt: "화면", thread: { topic: "기록" }, history: ["예전 글"], tone: "짧게", revision: 2 });
  const before = structuredClone(original);
  answer.mockResolvedValue(rewritten);
  const next = await rewriteFor(b, s, original, "가입", "editor", ai);
  expect(original).toEqual(before);
  expect(next).toMatchObject({
    text: rewritten, goal: "가입", status: "초안", author: "editor", channel: original.channel, source: original.source,
    noteId: original.noteId, image, alt: "화면", thread: { topic: "기록" }, history: [], revision: 0, date: original.date, time: "10:30",
  });
  expect(next.id).not.toBe(original.id);
  expect(next.tone).toBeUndefined();
});

test("AI가 연결되지 않으면 바꾼 척하지 않고 알린다", async () => {
  await expect(rewrite(undefined)).rejects.toThrow("AI를 연결");
});

test.each([
  ["없는 가격", rewritten.replace("3,900", "2,900"), "금액·숫자·링크"],
  ["없는 링크", rewritten + " https://other.example", "금액·숫자·링크"],
  ["빠진 링크", "퇴근 전에 오늘 한 일을 적어 보세요. 지금 가입해 보세요.", "금액·숫자·링크"],
  ["바뀐 결제 주기", rewritten.replace("월 3,900원", "연 3,900원"), "금액·숫자·링크"],
  ["빠진 결제 주기", rewritten.replace("월 3,900원", "3,900원"), "금액·숫자·링크"],
  ["빠진 금액", rewritten.replace("월 3,900원에 쓸 수 있어요. ", ""), "금액·숫자·링크"],
  ["프로토콜 없는 새 주소", rewritten + " other.example.com", "금액·숫자·링크"],
  ["같은 첫 문장", rewritten.replace("퇴근 전에 오늘 한 일을 적어 보세요.", "하루 기록을 모아요."), "바뀌지 않았습니다"],
  ["같은 끝 문장", "퇴근 전에 적어 보세요. https://example.com/r/a1 에서 확인하세요.", "바뀌지 않았습니다"],
])("%s은 저장하지 않는다", async (_, reply, message) => {
  await expect(rewrite(reply)).rejects.toThrow(message);
});

test("같은 해시태그를 그대로 써도 본문이 바뀌었으면 만든다", async () => {
  const { s, original } = await draft("하루 기록을 모아요. 지금 확인하세요.\n#기록 #업무");
  answer.mockResolvedValue("오늘 한 일을 적어 보세요. 어떤 기록을 남기고 싶나요?\n#기록 #업무");
  expect((await rewriteFor(b, s, original, "참여", "user", ai)).goal).toBe("참여");
  answer.mockResolvedValue("오늘 한 일을 적어 보세요. 지금 확인하세요.\n#기록");
  await expect(rewriteFor(b, s, original, "참여", "user", ai)).rejects.toThrow("바뀌지 않았습니다");
});

test("행사 글과 이미 처리한 글은 다시 쓰지 않는다", async () => {
  const { s, original } = await draft();
  await expect(rewriteFor(b, s, { ...original, status: "예약" }, "참여", "user", ai)).rejects.toThrow("초안만");
  await expect(rewriteFor(b, s, { ...original, event: { date: "2026-12-26", time: "16:00" } }, "참여", "user", ai)).rejects.toThrow("행사");
  expect(answer).toHaveBeenCalledTimes(1);
});

test("그날 남은 시간이 없으면 다음 날로, 지난 초안이면 내일로 잡는다", async () => {
  const { s, original } = await draft();
  answer.mockResolvedValue(rewritten);
  original.time = "23:30";
  expect(await rewriteFor(b, s, original, "가입", "user", ai)).toMatchObject({ date: "2026-12-24", time: "23:30" });
  Object.assign(original, { date: "2026-12-20", time: "10:00" });
  expect(await rewriteFor(b, s, original, "가입", "user", ai)).toMatchObject({ date: "2026-12-23", time: "10:00" });
});

test("목적을 정한 초안을 다시 만들면 목적을 함께 보낸다", async () => {
  const { s, original } = await draft();
  original.goal = "가입";
  answer.mockResolvedValue(JSON.stringify(["다르게 쓴 글"]));
  await remake(b, s, [original], "짧게", ai);
  expect(answer.mock.lastCall![1]).toMatchObject({ items: [{ goal: expect.stringContaining("가입") }] });
  expect(original.goal).toBe("가입");
});

test.each([
  ["월 3,900원", "매월 3900원"], ["월 3,900원", "한 달에 3,900원"], ["월 3,900원", "3,900원/월"], ["월 요금은 3,900원", "월 3,900원"],
  ["연 39,000원", "1년에 39,000원"], ["12개월 39,000원", "연 39,000원"], ["1만원", "10,000원"], ["$9.99", "9.99달러"],
  ["3,900원", "3,900원"], ["월 3,900원", "월 3,900원이에요. 3,900원이면 충분해요."], ["버전 3.5", "3.5 버전"], ["1,200명", "1200명"],
  ["https://example.com/r/a1", "example.com/r/a1에서"], ["https://www.Example.com/", "example.com을 보세요"], ["10월 3,900원", "10월 3,900원"],
])("뜻이 같은 표현은 막지 않는다: %s, %s", (original, text) => {
  expect(keepsFacts(original, original, text)).toBe(true);
});

test.each([
  ["월 3,900원", "3개월 3,900원"], ["월 3,900원", "주 3,900원"], ["3,900원", "월 3,900원"], ["무료", "유료"], ["무료", "써 보세요"],
  ["3,900원", "3,900달러"], ["버전 3.5", "버전 3.6"], ["https://example.com/a", "https://example.com/b"], ["example.com", "other.example.com"],
])("뜻이 달라진 표현은 막는다: %s, %s", (original, text) => {
  expect(keepsFacts(original, original, text)).toBe(false);
});

test("날짜의 월과 결제 주기의 월을 구분하고 소수는 주소로 보지 않는다", () => {
  expect(prices("10월 3,900원")).toEqual([{ period: "", amount: "원3900" }]);
  expect(prices("매주 2천원, 월 5,900원")).toEqual([{ period: "주", amount: "원2000" }, { period: "월", amount: "원5900" }]);
  expect(links("3.5배 빨라요. example.com에서 보세요.")).toEqual(["example.com"]);
});

test("방금 적은 일은 채널마다 첫 글로 쓰고 소재가 모자란 자리는 오류와 따로 알린다", async () => {
  const s = initial();
  const fresh = note("user", "있었던 일", "모르는 분이 처음으로 문의를 남겼어요.");
  let count = 0;
  answer.mockImplementation(async (_prompt, input) => JSON.stringify((input as { items: unknown[] }).items.map(() => "글 " + ++count)));
  const partial = vi.fn(), missing = vi.fn();
  const posts = await generate(b, s, "user", { fresh, onPartial: partial, onMissing: missing }, ai);
  const first = (channel: string) => posts.filter((p) => p.channel === channel)[0]?.noteId;
  expect([first("스레드"), first("인스타그램")]).toEqual([fresh.id, fresh.id]);
  expect(posts.filter((p) => p.noteId === fresh.id)).toHaveLength(2);
  expect(missing).toHaveBeenCalledOnce();
  expect(partial).not.toHaveBeenCalled();
  expect(s.notes).toEqual([]);
});

test("AI가 없어도 방금 적은 일로 첫 글을 만든다", async () => {
  const posts = await generate(b, initial(), "user", { fresh: note("user", "있었던 일", "모르는 분이 처음으로 문의를 남겼어요.") });
  expect(posts[0].text).toBe("모르는 분이 처음으로 문의를 남겼어요.");
});
