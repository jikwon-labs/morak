import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { generateText } from "./ai-text";
import { changeLaunchDate, launchPlan } from "./launch";
import { generate, launchBundle, note, remake, rewriteFor } from "./planner";
import { promotionIssue } from "./promotion";
import type { AiRequest } from "./quota";
import { initial, instant } from "./studio";

vi.mock("./ai-text", () => ({ generateText: vi.fn() }));
const answer = vi.mocked(generateText);
const ai = { brand: "one", user: "user", op: "출시 묶음 만들기", provider: "claude", revision: "1" } as AiRequest;
const b = { name: "업무 일지", id: "one", features: "하루 기록을 모아요.", mood: null, link_url: null };
const material = note("user", "새 기능 출시", "기록을 태그로 묶는 기능이에요. 기록 화면에서 태그를 눌러 고를 수 있어요. 월 3,900원이에요.");
const now = Date.parse("2026-12-22T18:00:00+09:00");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  answer.mockReset();
});
afterEach(() => vi.useRealTimers());

async function bundle() {
  const s = initial();
  const posts = await launchBundle(b, s, material, "2027-01-05", "스레드", "user");
  s.posts.unshift(...posts);
  return { s, posts };
}

test("출시 전, 당일, 이후 글을 따로 만들고 출처를 이어받는다", async () => {
  const { posts } = await bundle();
  expect(posts.map((p) => [p.launch!.step, p.date, p.time])).toEqual([
    ["티저", "2027-01-02", "10:00"], ["출시 소개", "2027-01-05", "10:00"], ["활용 팁", "2027-01-08", "10:00"],
  ]);
  expect(posts[0].text).toBe("1월 5일 출시 예정입니다.\n\n기록을 태그로 묶는 기능이에요.");
  expect(posts[1].text).toContain("오늘 출시했습니다.");
  expect(posts[2].text).toBe("이렇게 활용해 보세요.\n\n기록 화면에서 태그를 눌러 고를 수 있어요.");
  for (const p of posts) {
    expect(p).toMatchObject({ status: "초안", noteId: material.id, source: material.text });
    expect(promotionIssue(p, now)).toBe("");
  }
});

test("출시가 가까우면 티저를 당기고 내일 출시하면 뺀다", () => {
  expect(launchPlan("2026-12-24", "2026-12-22").map((p) => p.date)).toEqual(["2026-12-23", "2026-12-24", "2026-12-27"]);
  expect(launchPlan("2026-12-23", "2026-12-22").map((p) => p.step)).toEqual(["출시 소개", "활용 팁"]);
});

test("지난 출시일, 행사 모집 글, 이미 만든 묶음은 거절한다", async () => {
  const { s } = await bundle();
  await expect(launchBundle(b, initial(), material, "2026-12-22", "스레드", "user")).rejects.toThrow("내일부터");
  await expect(launchBundle(b, initial(), material, "2027-02-31", "스레드", "user")).rejects.toThrow("내일부터");
  await expect(launchBundle(b, s, material, "2027-02-01", "스레드", "user")).rejects.toThrow("이미 있습니다");
  const event = note("user", "행사 안내", "1월 5일 오후 4시 독서 모임. 댓글로 신청하세요.");
  await expect(launchBundle(b, initial(), event, "2027-01-05", "스레드", "user")).rejects.toThrow("행사 모집");
});

test("같은 시간에 다른 글이 있으면 비어 있는 시간으로 잡는다", async () => {
  const s = initial();
  const [other] = await generate(b, s, "user", { material: note("user", "기능 소개", "다른 글이에요.") });
  Object.assign(other, { date: "2027-01-05", time: "10:00" });
  const posts = await launchBundle(b, s, material, "2027-01-05", "스레드", "user");
  expect(posts.map((p) => p.time)).toEqual(["10:00", "10:30", "10:00"]);
});

test("티저는 출시 전에만, 나머지는 출시일부터 승인한다", async () => {
  const { posts: [teaser, intro, tip] } = await bundle();
  expect(promotionIssue({ ...teaser, date: "2027-01-05" }, now)).toContain("출시일 전");
  expect(promotionIssue({ ...intro, date: "2027-01-04" }, now)).toContain("출시일부터");
  expect(promotionIssue({ ...tip, date: "2027-01-05" }, now)).toBe("");
  // 지금 게시는 예약 날짜가 아니라 오늘 날짜로 본다.
  expect(promotionIssue(intro, now, true)).toContain("출시일부터");
  expect(promotionIssue(teaser, instant({ ...teaser, date: "2027-01-06" }), true)).toContain("출시일 전");
});

test("출시일을 바꾸면 간격을 지켜 옮기고 예약을 풀며 게시한 글은 그대로 둔다", async () => {
  const { s, posts: [teaser, intro, tip] } = await bundle();
  teaser.status = "게시됨";
  Object.assign(intro, { status: "예약", account: "acct", container: "old", text: "직접 고친 글" });
  const before = structuredClone(teaser);
  expect(changeLaunchDate(s, intro.launch!.id, "2027-01-12")).toEqual({ changed: 2, published: 1 });
  expect(teaser).toEqual(before);
  expect(intro).toMatchObject({ status: "초안", date: "2027-01-12", text: "직접 고친 글", launch: { date: "2027-01-12", review: "2027-01-05" } });
  expect(intro.account).toBeUndefined();
  expect(intro.container).toBeUndefined();
  expect(tip.date).toBe("2027-01-15");
  expect(promotionIssue(intro, now)).toContain("출시일이 바뀌었습니다");
  await expect(rewriteFor(b, s, intro, "가입", "user", ai)).rejects.toThrow("먼저 확인");
  changeLaunchDate(s, intro.launch!.id, "2027-01-20");
  expect(intro.launch!.review).toBe("2027-01-05");
  changeLaunchDate(s, intro.launch!.id, "2027-01-05");
  expect(intro.launch!.review).toBeUndefined();
  expect(intro.date).toBe("2027-01-05");
});

test("바뀐 출시일로 다시 만들면 새 날짜를 쓰고 확인 표시를 지운다", async () => {
  const { s, posts: [teaser] } = await bundle();
  changeLaunchDate(s, teaser.launch!.id, "2027-01-12");
  await remake(b, s, [teaser], "");
  expect(teaser.text).toContain("1월 12일 출시 예정");
  expect(promotionIssue(teaser, now)).toBe("");
});

test("제외한 출시 글을 다시 쓰면 묶음을 잇고 게시한 글은 잇지 않는다", async () => {
  const { s, posts: [teaser, intro] } = await bundle();
  Object.assign(teaser, { status: "제외", reason: "짧게", text: "예전 티저" });
  const [again] = await generate(b, s, "user", { original: teaser });
  expect(again).toMatchObject({ date: teaser.date, launch: { id: teaser.launch!.id, step: "티저" } });
  intro.status = "게시됨";
  const [other] = await generate(b, s, "user", { original: intro });
  expect(other.launch).toBeUndefined();
});

test("AI에 게시 시점을 알리고 다른 출시일을 쓰면 저장하지 않는다", async () => {
  const reply = (first: string) => JSON.stringify([first, "오늘 태그 기능을 출시했어요.", "태그를 눌러 기록을 골라 보세요."]);
  answer.mockResolvedValueOnce(reply("1월 5일에 태그 기능을 공개해요."));
  const posts = await launchBundle(b, initial(), material, "2027-01-05", "스레드", "user", ai);
  expect(posts[0].text).toBe("1월 5일에 태그 기능을 공개해요.");
  const { items } = answer.mock.lastCall![1] as { items: { launch: string }[] };
  expect(items.map((item) => item.launch.split(".")[0])).toEqual(["티저", "출시 소개", "활용 팁"]);
  expect(items[0].launch).toContain("1월 5일");
  answer.mockResolvedValueOnce(reply("1월 6일에 태그 기능을 공개해요."));
  await expect(launchBundle(b, initial(), material, "2027-01-05", "스레드", "user", ai)).rejects.toThrow("출시일과 다른 날짜");
});

test("출시 글을 목적별로 다시 써도 게시 시점을 지킨다", async () => {
  const { s, posts: [teaser] } = await bundle();
  answer.mockResolvedValue("태그로 기록을 묶어 보세요. 1월 5일에 만나요.");
  const next = await rewriteFor(b, s, teaser, "인지도", "user", ai);
  expect(next.launch).toEqual(teaser.launch);
  expect(answer.mock.lastCall![1]).toMatchObject({ launch: expect.stringContaining("출시 전") });
});
