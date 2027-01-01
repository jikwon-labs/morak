import { vi, expect, test, afterEach } from "vitest";
import { Readable } from "node:stream";
import {
  ApiError, authorize, available, exchange, publish, seal, TemporaryTokenError, tokenFor, type Connection,
} from "./providers";
import { decodeWebhook } from "./inbox";
import { emptyContent, noExpiry, type Post } from "./studio";

const httpsGet = vi.hoisted(() => vi.fn());
vi.mock("node:https", () => ({ get: httpsGet }));
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ db: vi.fn() }));
const a: Connection = {
  provider: "threads",
  remote: "test-user",
  brand: "test-brand",
  secret: "",
  problem: null,
  expires: new Date(),
};
const p: Post = {
  ...emptyContent("2026-12-22"),
  text: "테스트",
  id: "test",
  author: "a",
  status: "예약",
  source: "",
  why: "",
  revision: 0,
  history: [],
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  httpsGet.mockReset();
});
function instagram() {
  vi.stubEnv("APP_URL", "https://example.test");
  vi.stubEnv("TOKEN_KEY", "ab".repeat(32));
  vi.stubEnv("INSTAGRAM_CLIENT_ID", "app");
  vi.stubEnv("INSTAGRAM_CLIENT_SECRET", "sensitive");
  vi.stubEnv("INSTAGRAM_CONFIG_ID", "setup");
  vi.stubEnv("INSTAGRAM_VERSION", "");
}
function reply(value: unknown, statusCode = 200) {
  httpsGet.mockImplementationOnce((_url, _options, resolve) => {
    const response = Readable.from([JSON.stringify(value)]);
    resolve(Object.assign(response, { statusCode }));
    return response;
  });
}
function fake() {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ id: "box" }))
    .mockResolvedValueOnce(Response.json({ status: "FINISHED" }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
test("답글 승인은 선택한 스레드 게시물에만 요청한다", async () => {
  for (const approveReplies of [false, true]) {
    const fetch = fake().mockResolvedValueOnce(Response.json({ id: "posted" }))
      .mockResolvedValueOnce(Response.json({ id: "posted" }));
    await publish(a, "access", { ...p, thread: { approveReplies } });
    expect(fetch.mock.calls[0][1].body.get("enable_reply_approvals")).toBe(approveReplies ? "true" : null);
  }
});

test("게시 응답이 끊기면 재시도하지 않는다", async () => {
  const fetch = fake().mockRejectedValueOnce(new Error("timeout"));
  expect(await publish(a, "access", p)).toMatchObject({ status: "확인 불가", retryable: false });
  expect(fetch).toHaveBeenCalledTimes(3);
});
test("게시 후 조회가 실패해도 다시 보내지 않는다", async () => {
  fake()
    .mockResolvedValueOnce(Response.json({ id: "posted" }))
    .mockResolvedValueOnce(Response.json({ error: { code: 10 } }, { status: 403 }));
  expect(await publish(a, "access", p)).toMatchObject({ status: "확인 불가", remote: "posted", retryable: false });
});
test("한도 오류가 확실할 때만 대기 후 재시도한다", async () => {
  fake().mockResolvedValueOnce(Response.json({ error: { code: 4 } }, { status: 429, headers: { "retry-after": "300" } }));
  const before = Date.now();
  const result = await publish(a, "access", p);
  expect(result).toMatchObject({ status: "실패", retryable: true });
  expect(result.until).toBeGreaterThanOrEqual(before + 300000);
});
test("게시한 ID를 재조회한 뒤 성공 처리한다", async () => {
  fake()
    .mockResolvedValueOnce(Response.json({ id: "posted" }))
    .mockResolvedValueOnce(Response.json({ id: "posted" }));
  expect(await publish(a, "access", p)).toEqual({ status: "게시됨", remote: "posted" });
});
test("웹훅은 원문 작성자 계정과 이벤트를 구분하고 내가 보낸 DM은 건너뛴다", () => {
  const event = {
    values: {
      field: "replies",
      value: { id: "reply", text: "좋아요", username: "writer", root_post: { owner_id: "account" } },
    },
    time: 1700000000,
    target_id: "thread",
  };
  expect(decodeWebhook("threads", event)[0]).toMatchObject({ account: "account", event: "reply", kind: "답글" });
  expect(
    decodeWebhook("instagram", {
      entry: [
        {
          id: "1",
          messaging: [{ sender: { id: "me" }, timestamp: 123, message: { mid: "1", text: "abc", is_echo: true } }],
        },
      ],
    }),
  ).toEqual([]);
});

test("토큰 갱신이 지연되면 아직 유효한 토큰만 사용하고 인증 거절은 구분한다", async () => {
  vi.stubEnv("TOKEN_KEY", "ab".repeat(32));
  const account = {
    ...a,
    secret: seal({ access: "valid" }, a.brand + a.provider),
    expires: new Date(Date.now() + 86400000),
  };
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }))
      .mockResolvedValueOnce(Response.json({ error: { code: 190 } }, { status: 400 }))
      .mockRejectedValueOnce(new Error("timeout")),
  );
  await expect(tokenFor(account)).resolves.toBe("valid");
  await expect(tokenFor(account)).rejects.toBeInstanceOf(ApiError);
  await expect(tokenFor({ ...account, expires: new Date(0) })).rejects.toBeInstanceOf(TemporaryTokenError);
});

test("인스타그램은 권한 목록 대신 Meta에 저장한 구성으로 로그인을 요청한다", () => {
  instagram();
  const url = new URL(authorize("instagram", "random"));
  expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: "app", config_id: "setup", redirect_uri: "https://example.test/connect/instagram/callback",
    response_type: "code", override_default_response_type: "true", state: "random",
  });
  expect(available("instagram")).toBe(true);
  vi.stubEnv("INSTAGRAM_CONFIG_ID", "");
  expect(available("instagram")).toBe(false);
});

test("인스타그램 연결은 실제로 허용된 권한을 기록하고 만료가 없으면 갱신하지 않는다", async () => {
  instagram();
  const fetch = vi.fn().mockImplementation(async () => Response.json({ data: [{ id: "178", username: "morak" }] }));
  vi.stubGlobal("fetch", fetch);
  reply({ access_token: "access" });
  reply({ data: { is_valid: true, expires_at: 0, scopes: ["instagram_basic"] } });
  const result = await exchange("instagram", "code");
  expect(result).toEqual({
    handle: "morak", remote: "178", scopes: "instagram_basic", tokens: { access: "access" }, expires: new Date(noExpiry),
  });
  expect(fetch.mock.calls[0][0]).toBe("https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?fields=id%2Cusername");
  const account = { ...a, provider: "instagram" as const, secret: seal(result.tokens, a.brand + "instagram"), expires: result.expires };
  await expect(tokenFor(account)).resolves.toBe("access");
  await expect(tokenFor({ ...account, expires: new Date(Date.now() + 1000) })).resolves.toBe("access");
  await expect(tokenFor({ ...account, expires: new Date(0) })).rejects.toBeInstanceOf(ApiError);
  expect(fetch).toHaveBeenCalledTimes(1);

  // 권한을 읽지 못하면 받은 것으로 가정하지 않고 미확인으로 남긴다.
  reply({ access_token: "access", expires_in: 3600 });
  reply({ error: {} }, 400);
  const limited = await exchange("instagram", "code");
  expect(limited.scopes).toBe("");
  expect(+limited.expires).toBeLessThanOrEqual(Date.now() + 3600000);
});

test("무효이거나 이미 만료된 인스타그램 토큰은 연결하지 않는다", async () => {
  instagram();
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ data: [{ id: "178", username: "morak" }] })));
  for (const data of [{ is_valid: false }, { is_valid: true, expires_at: 1, scopes: ["instagram_basic"] }]) {
    reply({ access_token: "access" });
    reply({ data });
    await expect(exchange("instagram", "code")).rejects.toThrow();
  }
});

test("인스타그램 계정이 없거나 여러 개면 임의로 연결하지 않는다", async () => {
  instagram();
  const rows = [{ id: "1", username: "one" }, { id: "2", username: "two" }];
  for (const data of [[], rows]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ data })));
    reply({ access_token: "access" });
    await expect(exchange("instagram", "code")).rejects.toThrow();
  }
});
