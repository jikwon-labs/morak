import { existsSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { claudeResult, runClaude } from "./claude-runner";

const { execute, end } = vi.hoisted(() => ({ execute: vi.fn(), end: vi.fn() }));
vi.mock("node:child_process", () => ({ execFile: execute }));
vi.mock("server-only", () => ({}));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

const done = { type: "result", subtype: "success", is_error: false, stop_reason: "end_turn", result: " 결과 ",
  usage: { input_tokens: 3, cache_creation_input_tokens: 20, cache_read_input_tokens: 7, output_tokens: 40 } };
const answer = (error: Error | null, output: string) => execute.mockImplementation((_file, _args, _options, cb) => {
  cb(error, output);
  return { stdin: { on: vi.fn(), end } };
});

test("끝난 답과 캐시를 더한 사용량을 읽고 중간에 끊긴 답은 버린다", () => {
  expect(claudeResult(JSON.stringify(done))).toEqual({ text: "결과", usage: { input_tokens: 30, output_tokens: 40 } });
  expect(() => claudeResult(JSON.stringify({ ...done, stop_reason: "max_tokens" }))).toThrow();
  expect(() => claudeResult(JSON.stringify({ ...done, result: " " }))).toThrow();
});

test("로그인된 Claude Code를 서버의 비밀 값과 도구 없이 빈 폴더에서 실행한다", async () => {
  vi.stubEnv("APP_URL", "http://127.0.0.1:3217");
  vi.stubEnv("MORAK_CLAUDE_CODE", "/opt/claude");
  vi.stubEnv("TOKEN_KEY", "private-encryption-value");
  vi.stubEnv("ANTHROPIC_API_KEY", "other-key");
  vi.stubEnv("HOME", "/home/me");
  answer(null, JSON.stringify(done));
  expect((await runClaude("model", 5000, "지침", "자료")).text).toBe("결과");
  const [file, args, options] = execute.mock.calls[0];
  expect(file).toBe("/opt/claude");
  expect(args[args.indexOf("--tools") + 1]).toBe("");
  expect(args[args.indexOf("--setting-sources") + 1]).toBe("");
  expect(options.env.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
  expect(options.env.TOKEN_KEY).toBeUndefined();
  expect(options.env.ANTHROPIC_API_KEY).toBeUndefined();
  expect(options.env.HOME).toBe("/home/me");
  expect(options.cwd).toContain("morak-claude-");
  expect(existsSync(options.cwd)).toBe(false);
  expect(end).toHaveBeenCalledWith("자료");
});

test("인증 실패는 상태 코드로 알리고 결과가 없으면 실패한다", async () => {
  vi.stubEnv("APP_URL", "http://127.0.0.1:3217");
  vi.stubEnv("MORAK_CLAUDE_CODE", "/opt/claude");
  answer(Error("exit 1"), JSON.stringify({ type: "result", subtype: "success", is_error: true, api_error_status: 401, result: "거절" }));
  expect(await runClaude("model", 5000, "지침", "자료")).toEqual({ status: 401 });
  answer(Error("timeout"), "");
  await expect(runClaude("model", 5000, "지침", "자료")).rejects.toThrow("Claude Code 실행 실패");
});

test("공개 주소로 띄운 서버에서는 실행하지 않는다", async () => {
  vi.stubEnv("APP_URL", "https://example.com");
  vi.stubEnv("MORAK_CLAUDE_CODE", "/opt/claude");
  await expect(runClaude("model", 5000, "지침", "자료")).rejects.toThrow();
  expect(execute).not.toHaveBeenCalled();
});
