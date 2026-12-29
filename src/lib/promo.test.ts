import { beforeEach, expect, test, vi } from "vitest";
import { designPromo } from "../app/(app)/projects/[id]/promo-actions";
import { emptyContent, issues } from "./studio";
import { changeImages, promoHeadline } from "./promo";
import { InputError } from "./input";

const { generate, charge, access, key } = vi.hoisted(() => ({
  generate: vi.fn(), charge: vi.fn(), access: vi.fn(), key: vi.fn(),
}));
vi.mock("@/lib/quota", () => ({ aiRequest: key, chargeAI: charge }));
vi.mock("@/lib/ai-text", () => ({ generateText: generate }));
vi.mock("@/lib/project-action", () => ({ withProject: access }));
vi.mock("@/lib/input", async () => import("./input"));

const shape = { shape: "circle", x: 50, y: 50, width: 20, height: 40, color: "#fd9a23", angle: 0 };
const art = { background: "#101010", layers: [shape, { ...shape, x: 10 }, { ...shape, x: 90 }] };
beforeEach(() => {
  vi.resetAllMocks();
  access.mockImplementation((_id, _version, task) => task({ sql: {}, user: "writer",
    b: { name: "모락", mood: "담백하게" }, s: { brandColor: "#006644", logo: "/media/private" } }));
  key.mockResolvedValue({ user: "writer" });
});

test("홍보 삽화는 사용자가 고른 본문과 브랜드 정보로 한 번만 요청한다", async () => {
  generate.mockResolvedValue(JSON.stringify(art));
  expect(await designPromo("a", 2, "사진과 하루")).toEqual({ art, error: "" });
  expect(access).toHaveBeenCalledWith("a", 2, expect.any(Function));
  expect(charge).toHaveBeenCalledWith({}, "a", "writer", "홍보 이미지");
  expect(generate).toHaveBeenCalledExactlyOnceWith(expect.any(String),
    { text: "사진과 하루", brand: { name: "모락", mood: "담백하게", color: "#006644" } }, { user: "writer" });
});

test("권한이나 AI 연결이 없거나 한도를 넘으면 디자인을 요청하지 않는다", async () => {
  access.mockRejectedValueOnce(new InputError("권한 없음"));
  expect((await designPromo("a", 0, "글")).error).toBe("권한 없음");
  key.mockResolvedValueOnce(undefined);
  expect((await designPromo("a", 0, "글")).error).toContain("연결");
  expect(charge).not.toHaveBeenCalled();
  charge.mockRejectedValueOnce(new InputError("한도"));
  expect((await designPromo("a", 0, "글")).error).toBe("한도");
  expect(generate).not.toHaveBeenCalled();
});

test.each(["잘린 응답", JSON.stringify({ ...art, url: "https://example.org" }),
  JSON.stringify({ ...art, layers: [{ ...shape, color: "url(image)" }, shape, shape] })])(
  "잘못된 삽화는 다시 호출하지 않고 거절한다", async (input) => {
    generate.mockResolvedValueOnce(input);
    expect((await designPromo("a", 0, "글")).art).toBeNull();
    expect(generate).toHaveBeenCalledTimes(1);
  },
);

test("AI 삽화가 있을 때만 생성 표시를 강제하고 다른 첨부의 수동 표시는 보존한다", () => {
  const ordinary = { image: "photo", alt: "사진" };
  const generated = { image: "poster", alt: "홍보", generated: true };
  const marked = { image: "previous", alt: "기존" };
  const c = { ...emptyContent("2026-12-29"), ...ordinary, text: "선물" };
  const add = { ...c, ...changeImages(c, [ordinary, generated]) };
  expect(issues(add, "").map((i) => i.message)).toContain("AI 이미지 표시가 필요합니다.");
  const moved = { ...add, ...changeImages(add, [generated, ordinary]) };
  expect(moved).toMatchObject({ image: "poster", alt: "홍보", ai: true });
  expect(changeImages(moved, [ordinary]).ai).toBe(false);
  const manual = { ...c, ...marked, ai: true };
  const both = { ...manual, ...changeImages(manual, [marked, generated, ordinary]) };
  const rest = { ...both, ...changeImages(both, both.images!.filter((item) => !item.generated)) };
  expect(rest.ai).toBe(true);
  expect(changeImages(rest, [ordinary]).ai).toBe(false);
  expect(changeImages(rest, []).ai).toBe(false);
  expect(promoHeadline("https://example.com\n월 9,900원입니다. 다음 문장")).toBe("월 9,900원입니다.");
});
