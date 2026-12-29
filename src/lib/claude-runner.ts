import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensure } from "./input";
import { claudeCodeReady } from "./quota";
import type { Usage } from "./ai-ledger";

type Result = { text?: string; usage?: Usage; status?: number };

export function claudeResult(output: string): Result {
  const result = JSON.parse(output);
  if (result.is_error) return { status: result.api_error_status ?? undefined };
  ensure(result.type === "result" && result.subtype === "success" && result.stop_reason === "end_turn"
    && typeof result.result === "string" && result.result.trim(), "Claude 결과를 확인하지 못했습니다.");
  const { input_tokens: input, cache_creation_input_tokens: written = 0, cache_read_input_tokens: read = 0, output_tokens } = result.usage;
  return { text: result.result.trim(), usage: { input_tokens: input + written + read, output_tokens } };
}

/** 이 컴퓨터에 로그인된 공식 Claude Code를 그대로 실행한다. 모락은 인증 정보를 읽거나 저장하지 않고, 도구와 개인 설정은 모두 끈다. */
export async function runClaude(model: string, maxTokens: number, system: string, input: string) {
  ensure(claudeCodeReady());
  const dir = await mkdtemp(join(tmpdir(), "morak-claude-"));
  try {
    const output = await new Promise<string>((resolve, reject) => {
      const fail = () => reject(Error("Claude Code 실행 실패"));
      const child = execFile(process.env.MORAK_CLAUDE_CODE!, [
        "-p", "--output-format", "json", "--model", model, "--effort", "low", "--system-prompt", system, "--tools", "",
        "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--no-chrome",
      ], {
        cwd: dir, timeout: 90000, maxBuffer: 1024 * 1024, encoding: "utf8",
        env: {
          NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER,
          CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(maxTokens), MAX_THINKING_TOKENS: "0",
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1",
        },
      }, (error, stdout) => {
        // 인증 실패나 한도 초과는 종료 코드 1과 함께 결과 JSON을 남긴다.
        if (error && !stdout.trim()) return fail();
        resolve(stdout);
      });
      if (!child.stdin) return fail();
      child.stdin.on("error", fail);
      child.stdin.end(input);
    });
    return claudeResult(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
