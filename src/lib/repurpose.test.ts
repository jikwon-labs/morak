import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { change } from "../app/(app)/projects/[id]/actions";
import { generateText } from "./ai-text";
import { db, studio } from "./db";
import { note, remake, rewriteFor } from "./planner";
import type { AiRequest } from "./quota";
import { extractParts, repurpose, sourceLink } from "./repurpose";
import { initial, issues, joinParts, type Brand, type Post } from "./studio";
import { requireUser } from "./supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./ai-text", () => ({ generateText: vi.fn() }));
vi.mock("./supabase/server", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => import("./supabase/server"));
vi.mock("@/lib/db", async () => import("./db"));
vi.mock("@/lib/studio", async () => import("./studio"));
vi.mock("@/lib/planner", async () => import("./planner"));
vi.mock("@/lib/generation", async () => import("./generation"));
vi.mock("@/lib/cadence", async () => import("./cadence"));
vi.mock("@/lib/promotion", async () => import("./promotion"));
vi.mock("@/lib/milestones", async () => import("./milestones"));
vi.mock("@/lib/launch", async () => import("./launch"));
vi.mock("@/lib/series", async () => import("./series"));
vi.mock("@/lib/repurpose", async () => import("./repurpose"));
vi.mock("@/lib/slot", async () => import("./slot"));
vi.mock("@/lib/project-input", async () => import("./project-input"));

const answer = vi.mocked(generateText);
const ai = { brand: "one", user: "user", op: "긴 글 나누기", provider: "claude", revision: "1" } as AiRequest;
const b = { name: "업무 일지", id: "one", features: "하루 기록을 모아요.", mood: null, link_url: null };
const source = `태그를 만든 이유

기록이 300개를 넘자 찾기가 어려웠어요. 검색어도 자주 잊었어요.

처음에는 폴더를 만들었어요. 한 기록이 두 주제에 걸리면 고르기 어려웠어요.

그래서 태그로 바꿨어요. 기록 화면에서 태그를 누르면 모아 볼 수 있어요.`;
const material = { ...note("user", "개발 비하인드", source), link: "https://example.com/blog/tags" };
const reply = (parts: { text: string; quote: string }[], caption = "") => answer.mockResolvedValueOnce(JSON.stringify({ caption, parts }));
const good = [
  { text: "기록이 300개를 넘으니 찾기 어려웠어요.", quote: "기록이 300개를 넘자 찾기가 어려웠어요." },
  { text: "그래서 폴더 대신 태그를 만들었어요.", quote: "그래서 태그로 바꿨어요." },
];

beforeEach(() => { answer.mockReset(); });
afterEach(() => vi.unstubAllEnvs());

test("AI 없이도 문단마다 원문을 그대로 옮기고 제목은 다음 문단에 붙인다", async () => {
  const p = await repurpose(b, initial(), material, "스레드", "user");
  expect(p.parts).toHaveLength(3);
  expect(p.parts![0].text).toBe("태그를 만든 이유\n\n기록이 300개를 넘자 찾기가 어려웠어요. 검색어도 자주 잊었어요.");
  for (const part of p.parts!) expect(source).toContain(part.quote);
  expect(p).toMatchObject({ status: "초안", kind: "연속 글", text: joinParts(p.parts!), source, link: material.link, noteId: material.id });
  expect(issues(p, "")).toEqual([]);
});

test("카드뉴스는 장별 문안과 본문을 따로 두고 이미지를 요구한다", async () => {
  const p = await repurpose(b, initial(), material, "인스타그램", "user");
  expect(p.kind).toBe("카드뉴스");
  expect(p.parts).toHaveLength(3);
  expect(p.text).not.toBe(joinParts(p.parts!));
  expect(issues(p, "").map((i) => i.message)).toEqual(["인스타그램에 게시하려면 이미지가 필요합니다."]);
  p.parts![1].text = " ";
  expect(issues(p, "").map((i) => i.message)).toContain("비어 있는 카드 문안을 채우거나 빼 주세요.");
});

test("한도를 넘는 문단은 문장 끝에서 자르고 넣지 못한 내용의 개수를 알린다", async () => {
  const long = Array.from({ length: 12 }, (_, i) => `${i}번째 문단이에요. ` + "가".repeat(460) + ".").join("\n\n");
  const { parts, omitted } = extractParts(long, "스레드");
  expect(parts).toHaveLength(10);
  expect(parts[0].text).toBe("0번째 문단이에요.");
  expect(omitted).toBe(2);
  expect(extractParts("가".repeat(600) + ".\n\n짧은 문단이에요.", "스레드")).toMatchObject({ parts: [{ text: "짧은 문단이에요." }], omitted: 1 });
  const p = await repurpose(b, initial(), note("user", "참고 자료", long), "스레드", "user");
  expect(p.why).toContain("2개는 넣지 않았습니다");
});

test("마침표 없는 짧은 문단이 이어지거나 끝에 남아도 빠뜨리지 않는다", () => {
  const log = Array.from({ length: 10 }, (_, i) => `${i + 1}일차 태그 화면에서 오류를 하나 고침`);
  expect(extractParts(log.join("\n\n"), "스레드")).toEqual({ parts: log.map((text) => ({ text, quote: text })), omitted: 0 });
  expect(extractParts("첫 문장이에요.\n\n둘째 문장이에요.\n\n다음은 검색 기능", "스레드").parts.map((p) => p.text))
    .toEqual(["첫 문장이에요.", "둘째 문장이에요.", "다음은 검색 기능"]);
  expect(extractParts("개발 일지\n\n태그를 만든 이유\n\n찾기 어려웠어요.", "스레드").parts.map((p) => p.text))
    .toEqual(["개발 일지", "태그를 만든 이유\n\n찾기 어려웠어요."]);
});

test("소수점과 주소의 마침표에서는 문장을 자르지 않는다", () => {
  const { parts } = extractParts("버전 2.5를 https://example.com/a.html 에 올렸어요.\n\n다음 문단이에요.", "인스타그램");
  expect(parts[0].text).toBe("버전 2.5를 https://example.com/a.html 에 올렸어요.");
});

test("짧은 글, 행사 글, 이미 나눈 글은 거절한다", async () => {
  const s = initial();
  await expect(repurpose(b, s, note("user", "참고 자료", "한 문장이에요."), "스레드", "user")).rejects.toThrow("나눌 내용이 부족");
  const event = note("user", "행사 안내", "1월 5일 오후 4시 독서 모임.\n\n댓글로 신청하세요.");
  await expect(repurpose(b, s, event, "스레드", "user")).rejects.toThrow("행사 모집");
  s.posts.unshift(await repurpose(b, s, material, "스레드", "user"));
  await expect(repurpose(b, s, material, "스레드", "user")).rejects.toThrow("이미 있습니다");
  expect((await repurpose(b, s, material, "인스타그램", "user")).channel).toBe("인스타그램");
});

test("AI가 원문에 있는 문장을 인용하면 저장한다", async () => {
  reply(good, "기록을 태그로 모았어요. #기록");
  const p = await repurpose(b, initial(), material, "인스타그램", "user", ai);
  expect(p).toMatchObject({ parts: good, text: "기록을 태그로 모았어요. #기록" });
  expect(answer.mock.lastCall![1]).toMatchObject({ source, channel: "인스타그램" });
});

test("AI가 인용이나 숫자를 지어내거나 형식을 어기면 저장하지 않는다", async () => {
  const run = () => repurpose(b, initial(), material, "스레드", "user", ai);
  reply([good[0], { ...good[1], quote: "태그가 폴더보다 두 배 빨라요." }]);
  await expect(run()).rejects.toThrow("원문에 없는 문장");
  reply([{ ...good[0], text: "기록이 3,000개를 넘었어요." }, good[1]]);
  await expect(run()).rejects.toThrow("원문에 없는 숫자");
  reply([{ ...good[0], text: "가".repeat(451) }, good[1]]);
  await expect(run()).rejects.toThrow("너무 길어");
  reply([good[0]]);
  await expect(run()).rejects.toThrow("AI 응답");
  answer.mockResolvedValueOnce("죄송합니다.");
  await expect(run()).rejects.toThrow("AI 응답");
});

test("연속 글은 글마다 길이를 따로 보고 첫 글의 광고 표시를 확인한다", async () => {
  const p = await repurpose(b, initial(), material, "스레드", "user");
  const parts = [{ text: "가".repeat(400), quote: "" }, { text: "나".repeat(501), quote: "" }];
  expect(issues({ ...p, parts, text: joinParts(parts) }, "").map((i) => i.message)).toEqual(["2번째 글 · 글자 수가 1자 초과됐습니다."]);
  const ad = [{ text: "써 봤어요.", quote: "" }, { text: "제품을 제공받았어요.", quote: "" }];
  expect(issues({ ...p, parts: ad, text: joinParts(ad) }, "").map((i) => i.message)).toEqual(["협찬이나 제품 제공을 받았다면 첫 줄에 광고임을 표시해 주세요."]);
});

test("나눈 글은 다시 만들기와 목적별 다시 쓰기로 덮어쓰지 않는다", async () => {
  const s = initial();
  const p = await repurpose(b, s, material, "스레드", "user");
  s.posts.unshift(p);
  await expect(rewriteFor(b, s, p, "가입", "user", ai)).rejects.toThrow("직접 수정");
  await expect(remake(b, s, [p], "")).rejects.toThrow("직접 수정");
});

test("피드 소재는 근거에 있는 주소를 원문으로 쓴다", () => {
  expect(sourceLink(note("system", "피드", "글", "https://example.com/feed"))).toBe("https://example.com/feed");
  expect(sourceLink(note("user", "참고 자료", "글", "서비스 페이지 · https://example.com"))).toBeUndefined();
});

test.runIf(process.env.TEST_LOCAL_DB === "1")("순서와 인용을 저장하고 연속 글은 자동으로 예약하지 않는다", async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  const sql = db();
  const userId = crypto.randomUUID();
  vi.mocked(requireUser).mockResolvedValue({ userId } as Awaited<ReturnType<typeof requireUser>>);
  try {
    await sql`insert into auth.users(id,email) values(${userId},${userId + "@example.com"})`;
    const [brand] = await sql<Brand[]>`insert into public.brand(workspace_id,name,features)
      select workspace_id,'시험 일지','하루를 기록해요.' from public.workspace_member where user_id=${userId} returning id`;
    const state = async () => sql.begin((tx) => studio(tx, brand.id));
    async function submit(op: string, fields: Record<string, string>) {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      return change(brand.id, (await state()).version, op, form);
    }
    expect((await submit("소재 저장", { kind: "개발 비하인드", text: source, link: "javascript:alert(1)" })).error).toBe(true);
    expect((await submit("소재 저장", { kind: "개발 비하인드", text: source, link: material.link })).error).toBe(false);
    const [saved] = (await state()).s.notes;
    expect(saved.link).toBe(material.link);
    for (const channel of ["스레드", "인스타그램"])
      expect((await submit("긴 글 나누기", { id: saved.id, channel })).error).toBe(false);
    const [cards, chain] = (await state()).s.posts;
    const save = (p: Post, patch: object, op = "초안 저장") => submit(op, { id: p.id, content: JSON.stringify({ ...p, ...patch }) });

    const reversed = [...chain.parts!].reverse();
    expect((await save(chain, { parts: reversed, text: "다른 본문" })).error).toBe(false);
    let current = (await state()).s.posts[1];
    expect(current.parts).toEqual(reversed);
    expect(current.text).toBe(joinParts(reversed));
    expect((await save(current, { parts: [{ text: "글", quote: "원문에 없는 문장" }] })).message).toContain("원문에 없는 인용");
    expect((await save(current, { channel: "인스타그램" })).message).toContain("채널");
    expect((await save(current, { parts: undefined })).message).toContain("채널");
    expect((await save(cards, { parts: cards.parts!.slice(1) })).error).toBe(false);
    expect((await state()).s.posts[0].parts).toEqual(cards.parts!.slice(1));

    expect((await save(current, {}, "예약")).message).toContain("자동으로 게시할 수 없습니다");
    expect((await submit("묶음 승인", { posts: current.id })).message).toContain("자동으로 게시할 수 없습니다");
    expect((await submit("모두 다시 만들기", {})).message).toContain("다시 만들 초안이 없습니다");
    expect((await save(current, {}, "직접 하기")).error).toBe(false);
    current = (await state()).s.posts[1];
    expect(current).toMatchObject({ status: "직접 하기", parts: reversed });
  } finally {
    await sql`delete from public.workspace where id in (select workspace_id from public.workspace_member where user_id=${userId})`;
    await sql`delete from auth.users where id=${userId}`;
    await sql.end();
  }
});
