import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { afterAll, expect, test, vi } from "vitest";
import { db } from "../src/lib/db";
import { aiRequest, type AiRequest } from "../src/lib/quota";
import { models } from "../src/lib/ai-ledger";
import { cases, products, studioFor } from "./cases";
import { inspect } from "./checks";

vi.mock("server-only", () => ({}));
// EVAL_LOCAL이면 DB와 장부 없이 이 컴퓨터의 Claude Code로 보낸다. 쓴 금액은 evals/out/local-usage.txt에 달마다 쌓고, 한도를 넘으면 부르지 않는다.
const usageFile = "evals/out/local-usage.txt", month = new Date().toISOString().slice(0, 7);
const localLimit = Number(process.env.EVAL_LIMIT ?? 3);
const usedLocally = () => existsSync(usageFile)
  ? readFileSync(usageFile, "utf8").split("\n").filter((line) => line.startsWith(month)).reduce((sum, line) => sum + Number(line.split(" ")[1]), 0) : 0;
const spent = vi.hoisted(() => ({ input_tokens: 0, output_tokens: 0, requests: 0 }));
vi.mock("../src/lib/ai-ledger", async (original) => process.env.EVAL_LOCAL ? {
  ...await original<typeof import("../src/lib/ai-ledger")>(),
  reserveAI: async () => ({ id: "eval", token: "claude-code" }),
  settleAI: async (_id: string, _provider: string, _rejected: boolean, usage?: { input_tokens?: number; output_tokens?: number }) => {
    spent.requests++;
    spent.input_tokens += usage?.input_tokens ?? 0;
    spent.output_tokens += usage?.output_tokens ?? 0;
  },
} : original());

// 프로젝트에 등록한 키와 월 예산을 그대로 쓴다. 키는 출력하거나 파일에 적지 않는다.
const brand = process.env.EVAL_BRAND;
const only = process.env.EVAL_ONLY?.split(",");
const label = process.env.EVAL_LABEL ?? "run";
const rows: { id: string; [key: string]: unknown }[] = [];
if (process.env.EVAL_MODEL) models.claude = process.env.EVAL_MODEL;

async function request(op: string): Promise<AiRequest | undefined> {
  if (process.env.EVAL_LOCAL) {
    expect(usedLocally(), "이번 달 로컬 평가 한도를 다 썼습니다.").toBeLessThan(localLimit);
    return { brand: "eval", user: null, op, revision: "eval", provider: "claude" };
  }
  if (!brand) return;
  return db().begin(async (sql) => {
    const [owner] = await sql`select person from private.access where brand=${brand} and owner`;
    expect(owner, "프로젝트를 찾을 수 없습니다.").toBeTruthy();
    const ai = await aiRequest(sql, brand, owner.person, op);
    expect(ai, "AI 연결이 없습니다.").toBeTruthy();
    return ai;
  });
}

for (const c of cases.filter((c) => !only || only.includes(c.id)))
  test.concurrent(c.id, { timeout: 180_000 }, async () => {
    const b = products[c.product].brand, s = studioFor(c.product);
    const ai = await request("평가 · " + c.id);
    const started = Date.now();
    let outputs: Awaited<ReturnType<typeof c.run>> = [], error = "";
    try {
      outputs = await c.run(b, s, ai);
    } catch (e) {
      error = e instanceof Error ? e.message : "알 수 없는 오류";
    }
    rows.push({ id: c.id, look: c.look, model: ai ? models[ai.provider] : "AI 없음", seconds: (Date.now() - started) / 1000,
      error, issues: error ? [] : inspect(outputs, b, s.banned), outputs });
  });

afterAll(async () => {
  const dollars = (spent.input_tokens * 2 + spent.output_tokens * 10) / 1e6;
  if (process.env.EVAL_LOCAL) {
    mkdirSync("evals/out", { recursive: true });
    appendFileSync(usageFile, [month, dollars.toFixed(4), label].join(" ") + "\n");
  }
  rows.sort((x, y) => cases.findIndex((c) => c.id === x.id) - cases.findIndex((c) => c.id === y.id));
  mkdirSync("evals/out", { recursive: true });
  const file = "evals/out/" + new Date().toISOString().slice(0, 19).replaceAll(":", "") + "-" + label + ".json";
  writeFileSync(file, JSON.stringify(rows, null, 2));
  console.log(file, JSON.stringify(spent), "$" + dollars.toFixed(3));
  if (brand) await db().end();
});
