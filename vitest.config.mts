import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "기능", include: ["src/**/*.test.ts"] } },
      {
        // 화면은 서버 코드까지 함께 불러오므로 "@/" 경로를 풀어 준다.
        resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
        test: { name: "화면", include: ["src/**/*.test.tsx"] },
      },
    ],
  },
});
