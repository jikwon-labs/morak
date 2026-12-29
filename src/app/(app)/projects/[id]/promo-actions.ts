"use server";

import { z } from "zod";
import { withProject } from "@/lib/project-action";
import { chargeAI, aiRequest } from "@/lib/quota";
import { generateText } from "@/lib/ai-text";
import { ensure, InputError } from "@/lib/input";
import type { Illustration } from "@/lib/promo";

const color = z.string().regex(/^#[\da-f]{6}$/i);
const coordinate = z.number().min(0).max(100);
const size = z.number().min(1).max(150);
const illustration = z.strictObject({
  background: color,
  layers: z.array(z.strictObject({
    shape: z.enum(["circle", "rect", "ring", "star", "triangle"]),
    x: coordinate, y: coordinate, width: size, height: size,
    angle: z.number().min(-360).max(360), color,
  })).min(3).max(24),
});

export async function designPromo(id: string, version: number, input: string) {
  try {
    const text = z.string().trim().min(1).max(6000).parse(input);
    const { ai, brand } = await withProject(id, version, async ({ sql, user, b, s }) => {
      const ai = await aiRequest(sql, id, user, "홍보 이미지");
      ensure(ai, "프로젝트 설정에서 AI를 먼저 연결해 주세요.");
      await chargeAI(sql, id, user, "홍보 이미지");
      return { ai, brand: { name: b.name, mood: b.mood, color: s.brandColor ?? "#5e6ad2" } };
    });
    const raw = await generateText(
      '홍보 포스터 하단에 넣을 2:1 비율의 독창적인 벡터 일러스트를 설계하세요. 글의 핵심 사물을 단순한 도형 3~24개로 그립니다. 글자 없이 브랜드 색상과 대비되는 팔레트를 씁니다. 배경부터 앞쪽 순서로 {"background":"#RRGGBB","layers":[{"shape":"circle","x":50,"y":50,"width":25,"height":50,"angle":0,"color":"#RRGGBB"}]} 형태의 공백 없는 JSON만 반환하세요. shape는 circle(타원), rect, ring, triangle, star 중 하나. 중심 x,y는 각각 가로와 세로의 0~100%, width,height는 각각 1~150%, angle은 -360~360도입니다.',
      { brand, text }, ai,
    );
    ensure(raw, "이미지 디자인을 받지 못했습니다.");
    const art: Illustration = illustration.parse(JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, "")));
    return { art, error: "" };
  } catch (error) {
    return { art: null, error: error instanceof InputError ? error.message : "디자인을 만들지 못했습니다. 기본 디자인을 이용할 수 있습니다." };
  }
}
