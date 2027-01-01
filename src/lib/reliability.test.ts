import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { db, save, studio } from "./db";
import { runGeneration } from "./generation";
import { runProject } from "./worker";
import { seal, ApiError, metrics, publish, social, TemporaryTokenError, tokenFor } from "./providers";
import { WEEKDAYS } from "./cadence";
import { dateOf, day, emptyContent, initial, weekday, type Post, type Studio } from "./studio";

vi.mock("server-only", () => ({}));
vi.mock("./providers", async (load) => ({
  ...(await load<typeof import("./providers")>()),
  tokenFor: vi.fn(async () => "test"),
  publish: vi.fn(),
  metrics: vi.fn(),
  social: vi.fn(async () => []),
}));

const hour = day / 24;
const read = (id: string) => db().begin((tx) => studio(tx, id));
const write = (id: string, state: Studio) => db().begin((tx) => save(tx, id, state));
function post(): Post {
  return {
    ...emptyContent(dateOf(Date.now() - day * 2)),
    id: crypto.randomUUID(),
    text: "자동 시험",
    status: "예약",
    account: "acct",
    author: "system",
    history: [],
    revision: 0,
    source: "",
    why: "",
  };
}

describe.runIf(process.env.TEST_LOCAL_DB === "1")("예약과 생성 작업", () => {
  let pool: ReturnType<typeof db>;
  let id: string, user: string, workspace: string, state: Studio;
  beforeEach(async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("THREADS_EXTRAS", "");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("외부 요청 금지")));
    const sql = db();
    pool = sql;
    user = crypto.randomUUID();
    await sql`insert into auth.users(id,email) values(${user},${user + "@example.com"})`;
    const [row] = await sql`insert into public.brand(workspace_id,name,features)
      select workspace_id,'시험','서비스' from public.workspace_member where user_id=${user} returning id,workspace_id`;
    workspace = row.workspace_id;
    id = row.id;
    await sql`insert into private.connection (brand,provider,remote,handle,secret,expires,scopes)
      values (${id},'threads','acct','test','test',now()+interval '1 day','')`;
    state = { ...initial(), setup: 2 };
  });
  afterEach(async () => {
    await db()`delete from public.workspace where id=${workspace}`;
    await db()`delete from auth.users where id=${user}`;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });
  afterAll(async () => {
    await pool?.end();
  });

  test("이번 달에 만든 프로젝트에는 지난달 리포트를 만들지 않는다", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-03-01T09:00:00+09:00") });
    try {
      for (const [created, kinds] of [["2027-03-01T00:30:00+09:00", []], ["2027-02-28T23:30:00+09:00", ["2027-02 월간 리포트"]]] as const) {
        await db()`update public.brand set created_at=${created} where id=${id}`;
        await write(id, { ...state, setup: 0 });
        await runProject(id);
        const { s } = await read(id);
        expect(s.lastDay).toBe("2027-03-01");
        expect(s.reports.map((r) => r.kind)).toEqual(kinds);
        expect(s.notices.filter((n) => n.text.includes("지난달 리포트"))).toHaveLength(kinds.length);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  test("예약 후 행사 시각이 지나면 지연된 워커가 외부로 보내지 않는다", async () => {
    const text = "2020년 1월 1일 오후 4시 모임입니다. 댓글로 신청해 주세요.";
    state.posts.push({ ...post(), text, source: text, event: { date: "2020-01-01", time: "16:00" } });
    await write(id, state);
    await runProject(id);
    expect((await read(id)).s.posts[0]).toMatchObject({ status: "실패", error: expect.stringContaining("지났습니다") });
    expect(publish).not.toHaveBeenCalled();
  });

  test("워커가 다시 실행돼도 동영상 컨테이너는 한 번만 만들고 응답 유실 시 재게시하지 않는다", async () => {
    state.posts.push({ ...post(), video: crypto.randomUUID() });
    await write(id, state);
    vi.mocked(publish).mockResolvedValueOnce({ status: "예약", container: "box" })
      .mockResolvedValueOnce({ status: "확인 불가" });
    await Promise.all([runProject(id), runProject(id)]);
    const { s } = await read(id);
    expect(s.posts[0]).toMatchObject({ status: "예약", container: "box", attempts: 0 });
    expect(s.posts[0].retryAt).toBeGreaterThan(Date.now());
    expect(publish).toHaveBeenCalledTimes(1);
    delete s.posts[0].retryAt;
    await write(id, s);
    await Promise.all([runProject(id), runProject(id)]);
    await runProject(id);
    expect(publish).toHaveBeenCalledTimes(2);
    expect(vi.mocked(publish).mock.calls[1][2].container).toBe("box");
    expect((await read(id)).s.posts[0].status).toBe("확인 불가");
  });

  test("갱신 지연은 예약을 유지하며 계정을 끊지 않는다", async () => {
    state.posts.push(post());
    await write(id, state);
    vi.mocked(tokenFor).mockRejectedValueOnce(new TemporaryTokenError()).mockRejectedValueOnce(new TemporaryTokenError());
    await runProject(id);
    const [p] = (await read(id)).s.posts;
    expect(p.status).toBe("예약");
    expect(p.retryAt).toBeGreaterThan(Date.now());
    expect(publish).not.toHaveBeenCalled();
    const [account] = await db()`select problem from private.connection where brand=${id}`;
    expect(account.problem).toBeNull();
  });

  test("게시 확인을 보류해도 받은 ID를 보존하고 확인한 뒤 성과를 수집한다", async () => {
    state.posts.push(post());
    await write(id, state);
    vi.mocked(publish).mockResolvedValueOnce({ status: "확인 불가", remote: "sent" });
    await runProject(id);
    const { s } = await read(id);
    expect(s.posts[0]).toMatchObject({ status: "확인 불가", remote: "sent" });
    s.posts[0].status = "게시됨";
    s.posts[0].published = new Date(Date.now() - 2 * hour).toISOString();
    await write(id, s);
    vi.mocked(metrics).mockResolvedValueOnce({ views: 15, replies: 2, at: new Date().toISOString() });
    await runProject(id);
    expect(metrics).toHaveBeenCalledWith(expect.anything(), "test", "sent");
    expect((await read(id)).s.posts[0].latest?.views).toBe(15);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  test("삭제된 글은 잠시 건너뛰고 다음 글과 계정 성과를 수집한다", async () => {
    for (const remote of ["gone", "ok"]) {
      state.posts.push({ ...post(), remote, status: "게시됨", published: new Date(Date.now() - 2 * hour).toISOString() });
    }
    await write(id, state);
    vi.mocked(metrics)
      .mockRejectedValueOnce(new ApiError(404, 0))
      .mockResolvedValueOnce({ views: 27, replies: 2, at: new Date().toISOString() });
    await runProject(id);
    await runProject(id);
    const { s } = await read(id);
    expect(s.posts[0].metricsRetryAt).toBeGreaterThan(Date.now());
    expect(s.posts[1].latest?.views).toBe(27);
    expect(metrics).toHaveBeenCalledTimes(2);
    expect(social).toHaveBeenCalledTimes(1);
  });

  test("성과 알림은 화면에 하나로 모으고 1시간과 3시간 메일은 한 번씩 보낸다", async () => {
    vi.stubEnv("RESEND_API_KEY", "test");
    vi.stubEnv("MAIL_FROM", "local@example.com");
    const send = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", send);
    await db()`insert into private.profile(person,email,projects,topics)
      values(${user},'test@example.com',array[${id}::uuid],array['성과'])`;
    state.posts.push({
      ...post(),
      remote: "sent",
      status: "게시됨",
      published: new Date(Date.now() - 2 * hour).toISOString(),
    });
    await write(id, state);
    vi.mocked(metrics).mockResolvedValue({ views: 15, replies: 2, at: new Date().toISOString() });
    await runProject(id);
    const { s } = await read(id);
    s.posts[0].published = new Date(Date.now() - 4 * hour).toISOString();
    await write(id, s);
    await runProject(id);
    await runProject(id);
    expect(send).toHaveBeenCalledTimes(2);
    expect((await read(id)).s.notices.filter((n) => n.topic === "성과")).toHaveLength(1);
    const mail = await db()`select event from private.mail where brand=${id} and sent is not null`;
    expect(mail.map((m) => m.event.slice(-2)).sort()).toEqual([":1", ":3"]);
  });

  async function enableAI() {
    vi.stubEnv("TOKEN_KEY", "ab".repeat(32));
    await db()`insert into private.ai_key(brand,secret,monthly_limit)
      values (${id},${seal({ access: "test" }, "claude:" + id)},1000000)`;
  }

  test("AI 응답 대기 중에 잠금을 풀고 동시 수정 내용을 보존한다", async () => {
    await write(id, state);
    await enableAI();
    const generate = vi.fn(async () => {
      await db().begin(async (sql) => {
        await sql`select id from public.brand where id=${id} for update nowait`;
        await save(sql, id, { ...state, banned: "다른 탭의 수정" });
      });
      return Response.json({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: "text", text: "응답" }] });
    });
    vi.stubGlobal("fetch", generate);
    const request = { id, user, op: "질문", text: "시간", channel: "스레드" as const, key: "", reason: "", version: 1 };
    await expect(runGeneration(request)).rejects.toThrow("프로젝트 내용이 바뀌");
    expect((await read(id)).s.banned).toBe("다른 탭의 수정");
    expect(generate).toHaveBeenCalledTimes(1);
    await db()`insert into private.activity(brand,person,action) select ${id},${user},'질문' from generate_series(1,29)`;
    await expect(runGeneration({ ...request, version: 2 })).rejects.toThrow("30회");
  });

  const reply = () => {
    let count = 0;
    return vi.fn(async (_url: string, init: RequestInit) => {
      const { messages } = JSON.parse(String(init.body));
      const content = messages[0].content;
      const items = JSON.parse(typeof content === "string" ? content : content[0].text).items.length;
      return Response.json({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 },
        content: [{ type: "text", text: JSON.stringify(Array.from({ length: items }, () => "만든 글 " + ++count)) }] });
    });
  };

  test("소재가 모자란 주간 초안은 한 번만 만들고 다음 실행에서 AI를 다시 부르지 않는다", async () => {
    state.setup = 0;
    state.lastSync = new Date().toISOString();
    state.cadence.draftDay = WEEKDAYS[weekday(dateOf())];
    await write(id, state);
    await enableAI();
    const send = reply();
    vi.stubGlobal("fetch", send);
    await runProject(id);
    const first = (await read(id)).s;
    expect(first.posts.length).toBeGreaterThan(0);
    expect(first.lastWeek).toBe(dateOf());
    expect(first.notices.some((n) => n.text.includes("소재가 부족해"))).toBe(true);
    // 한 시간이 지나 알림이 재시도를 막지 않는 상태를 만든다.
    await write(id, { ...first, notices: [] });
    await runProject(id);
    expect((await read(id)).s.posts).toHaveLength(first.posts.length);
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("있었던 일은 초안과 함께 저장하고, 실패한 뒤 다시 눌러도 소재가 하나만 생긴다", async () => {
    state.setup = 0;
    await write(id, state);
    await enableAI();
    const text = "모르는 분이 처음으로 문의를 남겼어요.";
    const call = (version: number) => runGeneration({ id, user, op: "일주일 초안", text, channel: "스레드", key: "", reason: "", version });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status: 500 })));
    await expect(call(1)).rejects.toThrow();
    expect((await read(id)).s.notes).toHaveLength(0);
    vi.stubGlobal("fetch", reply());
    await call((await read(id)).version);
    const { s, version } = await read(id);
    expect(s.notes.map((n) => [n.kind, n.text])).toEqual([["있었던 일", text]]);
    expect(s.posts.some((p) => p.noteId === s.notes[0].id)).toBe(true);
    await call(version).catch(() => {});
    expect((await read(id)).s.notes).toHaveLength(1);
  });

  test("생성 중에 받은 통계는 새 초안과 함께 남는다", async () => {
    await write(id, state);
    await enableAI();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await write(id, { ...state, dashboard: { threads: [{ label: "팔로워", value: 7 }] } });
        return Response.json({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: "text", text: '["만든 초안"]' }] });
      }),
    );
    await runGeneration({
      id,
      user,
      op: "검색어로 만들기",
      text: "서비스",
      channel: "스레드",
      key: "",
      reason: "",
      version: 1,
    });
    const { s } = await read(id);
    expect(s.posts[0].text).toBe("만든 초안");
    expect(s.dashboard.threads?.[0].value).toBe(7);
  });

  test("팀원 저장과 토큰 거절이 겹쳐도 변경과 재연결 알림을 한 번씩 남긴다", async () => {
    await write(id, state);
    vi.mocked(tokenFor)
      .mockImplementationOnce(async () => {
        await write(id, { ...state, banned: "동시 저장" });
        throw new ApiError(400, 0, 190);
      })
      .mockRejectedValueOnce(new ApiError(400, 0, 190));
    await runProject(id);
    await runProject(id);
    const { s } = await read(id);
    const [account] = await db()`select problem from private.connection where brand=${id}`;
    expect(account.problem).toContain("다시 연결");
    expect(s.banned).toBe("동시 저장");
    expect(s.notices.filter((n) => n.text.includes("다시 연결"))).toHaveLength(1);
  });

  test("다시 쓰는 동안 원본 글의 성과만 바뀌면 새 초안과 성과를 함께 저장한다", async () => {
    const original = { ...post(), status: "게시됨" as const, published: new Date().toISOString() };
    state.posts = [original];
    await write(id, state);
    await enableAI();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const latest = { views: 53, replies: 1, at: new Date().toISOString() };
        await write(id, { ...state, posts: [{ ...original, latest, checked: 1 }] });
        return Response.json({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: "text", text: '["새로운 관점"]' }] });
      }),
    );
    await runGeneration({
      id,
      user,
      op: "다시 쓰기",
      text: "",
      channel: "스레드",
      key: original.id,
      reason: "",
      version: 1,
    });
    const { s } = await read(id);
    expect(s.posts[0].text).toBe("새로운 관점");
    expect(s.posts[1].latest?.views).toBe(53);
  });

  test("쓰지 않는 것을 확인한 지 일주일이 지난 이미지만 지운다", async () => {
    const add = async (name: string, days: number | null, brand = id) => {
      const [row] = await db()`insert into private.asset(brand,mime,body,created,unused)
        values(${brand},'image/jpeg',${Buffer.from(name)},now()-interval '60 days',now()-make_interval(days=>${days}::int)) returning id`;
      return "/media/" + row.id;
    };
    const left = async (marked = false) => (await db()`select convert_from(body,'UTF8') as name from private.asset
      where brand in (select id from public.brand where workspace_id=${workspace}) and (not ${marked} or unused is not null)`).map((row) => row.name).sort();
    const [other] = await db()`insert into public.brand(workspace_id,name,features) values(${workspace},'다른 시험','서비스') returning id`;
    const used: Record<string, string> = {};
    for (const name of ["글", "글 둘째 장", "제외한 글", "소재", "로고", "작성 중", "미리보기"]) used[name] = await add(name, 30);
    await add("버림", 8);
    await add("며칠 전에 뺌", 6);
    await add("오래됐지만 처음 확인", null);
    await add("다른 프로젝트", 30, other.id);
    const shot = (image: string) => ({ image, alt: "" });
    const date = dateOf(Date.now() + day * 3);
    await write(id, { ...state, logo: used["로고"],
      posts: [
        { ...post(), date, image: used["글"], images: [shot(used["글"]), shot(used["글 둘째 장"])] },
        { ...post(), status: "제외", image: used["제외한 글"] },
      ],
      notes: [{ id: crypto.randomUUID(), kind: "기능", text: "소재", image: used["소재"], reason: "", author: user, at: new Date().toISOString() }],
    });
    await db()`insert into private.personal(brand,person,draft) values(${id},${user},${JSON.stringify(shot(used["작성 중"]))}::text::jsonb)`;
    await db()`insert into private.preview(brand,post,body,media)
      values(${id},${crypto.randomUUID()},'글',${JSON.stringify({ images: [shot(used["미리보기"])] })}::text::jsonb)`;

    await runProject(id);
    const kept = [...Object.keys(used), "며칠 전에 뺌", "오래됐지만 처음 확인", "다른 프로젝트"].sort();
    expect(await left()).toEqual(kept);
    expect(await left(true)).toEqual(["다른 프로젝트", "며칠 전에 뺌", "오래됐지만 처음 확인"]);

    // 뺀 이미지는 다음 확인 때부터 일주일을 센다. 확인은 한 시간에 한 번만 한다.
    await write(id, { ...(await read(id)).s, logo: undefined });
    await runProject(id);
    expect(await left(true)).not.toContain("로고");
    const check = async () => {
      await write(id, { ...(await read(id)).s, lastSync: undefined });
      await runProject(id);
    };
    await check();
    expect(await left()).toEqual(kept);
    expect(await left(true)).toContain("로고");
    await db()`update private.asset set unused=unused-interval '8 days' where id=${used["로고"].slice(7)}`;
    await check();
    expect(await left()).toEqual(kept.filter((name) => name !== "로고"));
  });

  test("기존 프로젝트의 작업 일정을 채워도 이미 저장한 설정은 유지한다", async () => {
    const migration = readFileSync(
      new URL("../../supabase/migrations/20261222091500_existing_studios.sql", import.meta.url),
      "utf8",
    );
    const rollback = new Error("시험 취소");
    await expect(
      db().begin(async (sql) => {
        await sql.unsafe(migration);
        const [row] = await sql`select next_run<=now() as due from private.studio where brand=${id}`;
        expect(row.due).toBe(true);
        await save(sql, id, { ...state, banned: "유지" });
        await sql.unsafe(migration);
        expect((await studio(sql, id)).s.banned).toBe("유지");
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
