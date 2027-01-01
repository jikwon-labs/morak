import { expect, test, vi } from "vitest";
import { change } from "../app/(app)/projects/[id]/actions";
import { db, studio } from "./db";
import { emptyContent } from "./studio";
import { requireUser } from "./supabase/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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

test.runIf(process.env.TEST_LOCAL_DB === "1")("지금 게시는 사용자가 확인한 계정에만 올린다", async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  vi.stubEnv("CRON_SECRET", "test");
  const sql = db();
  const userId = crypto.randomUUID();
  vi.mocked(requireUser).mockResolvedValue({ userId } as Awaited<ReturnType<typeof requireUser>>);
  try {
    await sql`insert into auth.users(id,email) values(${userId},${userId + "@example.com"})`;
    const [brand] = await sql<{ id: string }[]>`insert into public.brand(workspace_id,name,features)
      select workspace_id,'시험 일지','하루를 기록해요.' from public.workspace_member where user_id=${userId} returning id`;
    const state = () => sql.begin((tx) => studio(tx, brand.id));
    const publish = async (account: string) => {
      const form = new FormData();
      form.set("content", JSON.stringify({ ...emptyContent("2027-01-01"), text: "시험 글" }));
      form.set("account", account);
      return change(brand.id, (await state()).version, "지금 게시", form);
    };
    expect((await publish("")).message).toContain("계정을 연결");
    await sql`insert into private.connection(brand,provider,remote,handle,secret,scopes,expires)
      values(${brand.id},'threads','new','new','fake','',now()+interval '1 day')`;
    expect(await publish("old")).toMatchObject({ error: true, message: expect.stringContaining("계정이 바뀌었습니다") });
    expect((await state()).s.posts).toHaveLength(0);
    expect((await publish("new")).error).toBe(false);
    expect((await state()).s.posts).toMatchObject([{ status: "예약", account: "new" }]);
  } finally {
    await sql`delete from public.workspace where id in (select workspace_id from public.workspace_member where user_id=${userId})`;
    await sql`delete from auth.users where id=${userId}`;
    await sql.end();
    vi.unstubAllEnvs();
  }
});
