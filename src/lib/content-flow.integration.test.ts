import { expect, test, vi } from "vitest";
import { autosave, change } from "../app/(app)/projects/[id]/actions";
import { pageMaterials } from "../app/(app)/projects/[id]/quality-actions";
import { generateText } from "./ai-text";
import { db, studio } from "./db";
import { readPublicText } from "./feeds";
import { checkFacts } from "./product-facts";
import { addDays, dateOf, emptyContent, initial, type Brand } from "./studio";
import { recordPage } from "./page-changes";
import { keepsFacts } from "./rewrite-check";
import { requireUser } from "./supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./supabase/server", () => ({ requireUser: vi.fn() }));
vi.mock("./feeds", () => ({ readPublicText: vi.fn() }));
vi.mock("./ai-text", () => ({ generateText: vi.fn() }));

// 서버 액션과 시험에서 같은 모듈을 사용한다.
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
vi.mock("@/lib/project-action", async () => import("./project-action"));
vi.mock("@/lib/page-changes", async () => import("./page-changes"));
vi.mock("@/lib/page-materials", async () => import("./page-materials"));
vi.mock("@/lib/quota", async () => import("./quota"));
vi.mock("@/lib/input", async () => import("./input"));
vi.mock("@/lib/quality", async () => import("./quality"));

test.runIf(process.env.TEST_LOCAL_DB === "1")(
  "가격 변경을 한 번만 소재로 저장하고 출시 글을 가입용으로 다시 써서 예전 가격을 고친다",
  async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
    const sql = db();
    const userId = crypto.randomUUID();
    vi.mocked(requireUser).mockResolvedValue({ userId } as Awaited<ReturnType<typeof requireUser>>);
    const url = "https://example.com/pricing";
    const before = "월 3,900원입니다.";
    const current = "월 5,900원입니다.";
    try {
      await sql`insert into auth.users(id,email) values(${userId},${userId + "@example.com"})`;
      const [brand] = await sql<Brand[]>`insert into public.brand(workspace_id,name,features,link_url)
        select workspace_id,'시험 일지','하루를 기록해요.',${url} from public.workspace_member
        where user_id=${userId} returning id,name,features,mood,link_url`;
      const state = () => sql.begin((tx) => studio(tx, brand.id));
      async function submit(op: string, fields: Record<string, string>) {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) form.set(key, value);
        const result = await change(brand.id, (await state()).version, op, form);
        expect(result.error, result.message).toBe(false);
      }
      for (const price of [before, current, current]) {
        vi.mocked(readPublicText).mockResolvedValueOnce("<p>" + price + "</p>");
        const result = await pageMaterials(brand.id, (await state()).version);
        expect(result.error).toBe("");
      }
      const { s } = await state();
      expect(s.servicePage?.changes).toEqual([{ kind: "가격", before: [before], after: [current] }]);
      expect(s.notes).toHaveLength(0);
      await submit("페이지 문장 저장", { text: current });
      await submit("페이지 문장 저장", { text: current });
      const { notes } = (await state()).s;
      expect(notes).toHaveLength(1);
      expect(notes[0].reason).toContain(url);
      const date = addDays(dateOf(), 10);
      await submit("출시 묶음 만들기", { id: notes[0].id, channel: "스레드", date });
      const bundle = (await state()).s.posts;
      expect(bundle.map((p) => p.launch?.step)).toEqual(["티저", "출시 소개", "활용 팁"]);
      const original = bundle[1];
      const text = "오늘 한 일을 기록해 보세요. " + current + " 지금 가입해 보세요.";
      vi.mocked(generateText).mockResolvedValueOnce(text);
      await submit("목적별 다시 쓰기", { id: original.id, reason: "가입" });
      const drafts = (await state()).s;
      const [copy] = drafts.posts;
      expect(drafts.posts.slice(1)).toEqual(bundle);
      expect(copy.launch).toEqual(original.launch);
      expect(copy).toMatchObject({ status: "초안", text, goal: "가입", channel: "스레드", source: current, noteId: notes[0].id });
      const oldText = copy.text.replace(current, before);
      await submit("초안 저장", { id: copy.id, content: JSON.stringify({ ...copy, text: oldText }) });
      const edited = (await state()).s;
      const [difference] = checkFacts(edited.posts[0].text, brand, edited);
      expect(difference).toMatchObject({ claim: before, status: "자료와 다름" });
      expect(difference.evidence).toContainEqual(expect.objectContaining({ url, quote: current }));
      const corrected = oldText.replace(difference.claim, current);
      await submit("초안 저장", { id: copy.id, content: JSON.stringify({ ...copy, text: corrected }) });
      const saved = (await state()).s;
      expect(saved.posts.slice(1)).toEqual(bundle);
      expect(saved.posts[0]).toMatchObject({ id: copy.id, text, goal: "가입", noteId: notes[0].id, source: current });
      expect(checkFacts(saved.posts[0].text, brand, saved)[0].status).toBe("자료와 일치");
      // 지울 예정이던 이미지도 다시 붙이면 기록을 비운다.
      for (const save of [
        (image: string) => autosave(brand.id, { ...emptyContent(date), image }),
        (image: string) => submit("초안 저장", { id: copy.id, content: JSON.stringify({ ...copy, text, image }) }),
      ]) {
        const [asset] = await sql`insert into private.asset(brand,mime,body,unused)
          values(${brand.id},'image/jpeg','',now()-interval '6 days') returning id`;
        await save("/media/" + asset.id);
        expect(await sql`select unused from private.asset where id=${asset.id}`).toMatchObject([{ unused: null }]);
      }
      await submit("예약", { id: copy.id, content: JSON.stringify(saved.posts[0]) });
      expect((await state()).s.posts[0].status).toBe("예약");
      await submit("출시일 변경", { id: original.id, date: addDays(date, 2) });
      const changed = (await state()).s.posts;
      expect(changed).toHaveLength(4);
      for (const post of changed) {
        expect(post.status).toBe("초안");
        expect(post.launch?.review).toBe(date);
      }
    } finally {
      await sql`delete from public.workspace where id in (select workspace_id from public.workspace_member where user_id=${userId})`;
      await sql`delete from auth.users where id=${userId}`;
      await sql.end();
      vi.unstubAllEnvs();
    }
  },
);

test("가입용 글에서 금액 뒤로 옮긴 결제 주기도 같은 기준으로 검수한다", () => {
  const s = initial();
  const brand = { id: "test", name: "시험", features: "", mood: null, link_url: "https://example.com/" };
  const source = "월 5,900원";
  recordPage(s, brand.link_url, [source]);
  const rewritten = "5,900원/월";
  expect(keepsFacts(source, source, rewritten)).toBe(true);
  expect(checkFacts(rewritten, brand, s)[0].status).toBe("자료와 일치");
  expect(checkFacts("5,900원(월)", brand, s)[0].status).toBe("자료와 일치");
  expect(checkFacts("월 5,900원/연", brand, s)[0].status).toBe("확인할 자료 없음");
  expect(checkFacts("3,900원/월", brand, s)[0].status).toBe("자료와 다름");
  expect(checkFacts("5,900원/연", brand, s)[0].status).toBe("확인할 자료 없음");
});
