import { expect, test } from "vitest";
import { cardText, readCards, shownLink } from "./cards";

test("문단마다 첫 문장을 큰 글로 나누고 주소와 해시태그는 뺀다", () => {
  expect(cardText("https://example.com\n월 9,900원입니다. 첫 달은 무료예요. 언제든 해지해요.\n\n사진만 올려도 돼요.\n글은 안 써도 돼요.\n\n#일기 #기록\n[AI 생성 이미지]"))
    .toBe("월 9,900원입니다.\n첫 달은 무료예요. 언제든 해지해요.\n\n사진만 올려도 돼요.\n글은 안 써도 돼요.");
  expect(cardText("1. 첫째는 기록 2. 둘째는 공유")).toBe("1. 첫째는 기록 2. 둘째는 공유");
  expect(cardText("올해 목표는 100? 지금 시작하세요. 2027. 1. 5. 오픈!")).toBe("올해 목표는 100?\n지금 시작하세요. 2027. 1. 5. 오픈!");
  expect(cardText(" \n\n ")).toBe("");
  expect(cardText("[출시 기념 할인]\n\n[광고] 이번 주까지예요.")).toBe("[출시 기념 할인]\n\n[광고] 이번 주까지예요.");
});

test("긴 문단은 문장을 자르지 않고 다음 장으로 넘긴다", () => {
  const text = "첫 문장이에요. 둘째 문장이에요. 셋째 문장이에요. 넷째 문장이에요.";
  expect(readCards(cardText(text, 20))).toEqual([
    { title: "첫 문장이에요.", body: "둘째 문장이에요. 셋째 문장이에요." }, { title: "넷째 문장이에요.", body: "" },
  ]);
  const long = "가".repeat(300) + ".";
  expect(readCards(cardText("제목이에요. " + long))).toEqual([{ title: "제목이에요.", body: long }]);
});

test("해시 기호가 길게 이어져도 바로 끝난다", () => {
  const start = performance.now();
  expect(cardText("제목\n" + "#".repeat(5000) + " 일반 문구")).toContain("일반 문구");
  expect(performance.now() - start).toBeLessThan(200);
});

test("빈 줄로 나뉜 묶음을 카드로 읽는다", () => {
  expect(readCards("\n큰 글\n작은 글\n둘째 줄\n \n\n다음 장\n")).toEqual([
    { title: "큰 글", body: "작은 글\n둘째 줄" }, { title: "다음 장", body: "" },
  ]);
  expect(readCards("")).toEqual([]);
});

test("주소는 도메인만 있을 때만 끝의 빗금을 뺀다", () => {
  expect(shownLink("https://morak.example/")).toBe("morak.example");
  expect(shownLink("https://example.com/share/?next=/")).toBe("example.com/share/?next=/");
  expect(shownLink("http://example.com/app/")).toBe("example.com/app/");
  expect(shownLink("")).toBe("");
});
