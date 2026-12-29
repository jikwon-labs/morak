"use server";

import { revalidatePath } from "next/cache";
import { save } from "@/lib/db";
import { recordPage } from "@/lib/page-changes";
import { z } from "zod";
import { InputError, ensure } from "@/lib/input";
import { withProject } from "@/lib/project-action";
import { aiRequest, chargeAI } from "@/lib/quota";
import { readMaterials } from "@/lib/page-materials";
import { disclosure, draftStrategies, spelling, type Suggestion } from "@/lib/quality";

function message(error: unknown, fallback: string) {
  return error instanceof InputError ? error.message : fallback;
}

export async function strategies(id: string, version: number) {
  try {
    const { b, s, ai } = await withProject(id, version, async ({ sql, user, b, s }) => {
      const ai = await aiRequest(sql, id, user, "전략 초안");
      ensure(ai, "AI 연결 설정을 확인해 주세요.");
      await chargeAI(sql, id, user, "전략 초안");
      return { b, s, ai };
    });
    return { plans: await draftStrategies(b, s, ai), error: "" };
  } catch (error) {
    return { plans: [], error: message(error, "전략을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.") };
  }
}

export async function proofread(id: string, version: number, input: string) {
  const suggestions: Suggestion[] = [];
  try {
    const text = z.string().min(1).max(6000).parse(input);
    const ai = await withProject(id, version, async ({ sql, user }) => {
      const request = await aiRequest(sql, id, user, "글 검수");
      if (request) await chargeAI(sql, id, user, "글 검수");
      return request;
    });
    suggestions.push(...disclosure(text));
    if (ai) suggestions.push(...(await spelling(text, ai)));
    return { suggestions, error: "" };
  } catch (error) {
    return { suggestions, error: message(error, "맞춤법 검사를 마치지 못했습니다. 잠시 후 다시 시도해 주세요.") };
  }
}

export async function pageMaterials(id: string, version: number) {
  try {
    const url = await withProject(id, version, async ({ b }) => b.link_url);
    ensure(url, "프로젝트에 서비스 주소를 입력해 주세요.");
    const lines = await readMaterials(url);
    ensure(lines.length, "페이지에서 소재로 쓸 문장을 찾지 못했습니다.");
    // 페이지를 읽는 동안 권한이나 프로젝트가 바뀌었을 수 있다.
    await withProject(id, version, async ({ b, sql, s }) => {
      ensure(b.link_url === url, "서비스 주소가 바뀌었습니다. 다시 확인해 주세요.");
      recordPage(s, url, lines);
      await save(sql, id, s);
    });
    revalidatePath("/projects/" + id);
    return { lines, error: "" };
  } catch (error) {
    return { lines: [], error: message(error, "페이지를 읽지 못했습니다. 바로 열리는 공개 HTTPS 주소인지 확인해 주세요.") };
  }
}
