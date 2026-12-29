import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";

loadEnvFile(".env.local");
export default defineConfig({ test: { include: ["evals/*.eval.ts"], fileParallelism: false, maxConcurrency: 3 } });
