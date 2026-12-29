import { expect, test, vi } from "vitest";
import { db, save, studio } from "./db";
import { readPublicText } from "./feeds";
import { recordPage } from "./page-changes";
import { note } from "./planner";
import { checkFacts } from "./product-facts";
import { initial, type Brand } from "./studio";
import { runProject } from "./worker";

vi.mock("server-only", () => ({}));
vi.mock("./feeds", () => ({ readPublicText: vi.fn(), readFeed: vi.fn() }));

test.runIf(process.env.TEST_LOCAL_DB === "1")(
  "자동 확인은 최신 가격을 검수에 반영하고, 실패하거나 사용자가 확인을 끄면 마지막 값을 유지한다",
  async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
    vi.stubEnv("RESEND_API_KEY", "");
    const sql = db();
    const url = "https://example.com/pricing";
    const read = vi.mocked(readPublicText);
    const workspace = crypto.randomUUID();
    try {
      await sql`insert into public.workspace(id) values(${workspace})`;
      const [brand] = await sql<Brand[]>`insert into public.brand(workspace_id,name,features,link_url)
        values(${workspace},'요금 확인','기록 서비스',${url}) returning id,name,features,mood,link_url`;
      const load = () => sql.begin(async (tx) => (await studio(tx, brand.id)).s);
      const store = (s: ReturnType<typeof initial>) => sql.begin((tx) => save(tx, brand.id, s));
      const run = () => runProject(brand.id);
      const before = "월 9,900원", after = "월 12,900원";
      const s = initial();
      s.setup = 1;
      recordPage(s, url, [before]);
      await store(s);
      await run();
      expect(read).not.toHaveBeenCalled();

      const enabled = await load();
      delete enabled.lastSync;
      enabled.servicePage!.watching = true;
      const saved = note("user", "참고 자료", before, "서비스 페이지 · " + url);
      enabled.notes.push(saved);
      await store(enabled);
      read.mockResolvedValue(`<p>${after}</p>`);
      await run();
      await run();
      expect(read).toHaveBeenCalledExactlyOnceWith(url, true);
      const changed = await load();
      expect(changed.servicePage?.changes).toEqual([{ kind: "가격", before: [before], after: [after] }]);
      expect(changed.notes).toEqual([saved]);
      expect(checkFacts(before, brand, changed)[0]).toMatchObject({
        status: "자료와 다름", evidence: [{ url, quote: after }],
      });
      expect(checkFacts(after + "입니다.", brand, changed)[0].status).toBe("자료와 일치");

      for (const suffix of ["에 쓸 수 있어요.", "에 이용할 수 있습니다.", "에 써 보세요."]) {
        expect(checkFacts(before + suffix, brand, changed)).toMatchObject([{ kind: "가격", status: "자료와 다름" }]);
      }

      delete changed.lastSync;
      await store(changed);
      read.mockRejectedValueOnce(new Error("연결 실패"));
      await run();
      const failed = await load();
      expect(failed.servicePage).toEqual({ ...changed.servicePage, failed: true });

      // 페이지 응답이 오기 전에 사용자가 자동 확인을 끈다.
      delete failed.lastSync;
      await store(failed);
      read.mockImplementationOnce(async () => {
        const current = await load();
        current.servicePage!.watching = false;
        await store(current);
        return "<p>월 19,900원</p>";
      });
      await run();
      expect(read).toHaveBeenCalledTimes(3);
      expect((await load()).servicePage).toEqual({ ...failed.servicePage, watching: false });
    } finally {
      await sql`delete from public.workspace where id=${workspace}`;
      await sql.end();
      vi.unstubAllEnvs();
    }
  },
);
