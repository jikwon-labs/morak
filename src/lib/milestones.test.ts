import { expect, test, vi } from "vitest";
import { db, save, studio } from "./db";
import { initial } from "./studio";
import { addMilestone, milestoneText } from "./milestones";
import { runProject } from "./worker";

vi.mock("server-only", () => ({}));
const goal = { metric: "가입", target: 2, start: "2025-12-30", end: "2025-12-31" };

test("잘못된 기간, 목표치와 다시 등록한 같은 목표를 거절한다", () => {
  const s = initial();
  for (const patch of [{ target: 0 }, { target: 1.5 }, { start: "2026-01-01" }, { end: "2025-12-32" }])
    expect(() => addMilestone(s, { ...goal, ...patch })).toThrow();
  addMilestone(s, goal);
  s.milestones![0].status = "닫힘";
  expect(() => addMilestone(s, goal)).toThrow("같은 기간");
  addMilestone(s, { ...goal, start: "2025-12-31" });
  expect(s.milestones).toHaveLength(2);
});

test.runIf(process.env.TEST_LOCAL_DB === "1")("한국 시간 집계 양끝의 가입만 세고 목표 달성 제안은 한 번만 남긴다", async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  vi.stubEnv("RESEND_API_KEY", "");
  const sql = db();
  const [workspace] = await sql`insert into public.workspace default values returning id`;
  try {
    const [b, other] = await sql`insert into public.brand(workspace_id,name,features)
      values (${workspace.id},'첫째','시험'),(${workspace.id},'둘째','시험') returning id`;
    const [link, foreign] = await sql`insert into private.tracking(id,brand,destination,label)
      values (gen_random_uuid(),${b.id},'https://example.com','가'),(gen_random_uuid(),${other.id},'https://example.com','나') returning id`;
    await sql`insert into private.conversion(link,event,kind,created) values
      (${link.id},gen_random_uuid(),'sign_up','2025-12-29T14:59:59Z'),
      (${link.id},gen_random_uuid(),'sign_up','2025-12-29T15:00:00Z'),
      (${link.id},gen_random_uuid(),'sign_up','2025-12-31T14:59:59Z'),
      (${link.id},gen_random_uuid(),'sign_up','2025-12-31T15:00:00Z'),
      (${link.id},gen_random_uuid(),'visit','2025-12-31T00:00:00Z'),
      (${foreign.id},gen_random_uuid(),'sign_up','2025-12-31T00:00:00Z')`;
    const s = initial();
    s.setup = 1;
    addMilestone(s, { ...goal, metric: "방문" });
    addMilestone(s, goal);
    const store = (state: typeof s) => sql.begin((tx) => save(tx, b.id, state));
    const load = () => sql.begin(async (tx) => (await studio(tx, b.id)).s);
    await store(s);
    await runProject(b.id);
    const result = await load();
    expect(result.milestones).toMatchObject([{ status: "달성", count: 2 }, { status: "종료", count: 1 }]);
    expect(milestoneText(result.milestones![0])).toBe("2025-12-30 ~ 2025-12-31 · 추적 링크를 통한 가입 이벤트 2건");
    expect(result.notes).toEqual([]);
    expect(result.notices.filter((n) => n.topic === "소재")).toHaveLength(1);
    delete result.lastSync;
    await store(result);
    await runProject(b.id);
    expect((await load()).notices).toEqual(result.notices);
  } finally {
    await sql`delete from public.workspace where id=${workspace.id}`;
    await sql.end();
    vi.unstubAllEnvs();
  }
});
