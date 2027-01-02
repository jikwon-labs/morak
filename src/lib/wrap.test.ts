import { expect, test } from "vitest";
import { balanceWords, wrapWords } from "./wrap";

const count = (line: string) => [...line].length;

test("단어 중간에서 줄을 바꾸지 않는다", () => {
  expect(wrapWords("혼자 만드는 사람은 알리는 일도 혼자 해요.", 16, count)).toEqual(["혼자 만드는 사람은 알리는", "일도 혼자 해요."]);
});
test("한 줄보다 긴 단어만 글자 단위로 나눈다", () => {
  expect(wrapWords("주소 abcdefghij 끝", 6, count)).toEqual(["주소", "abcdef", "ghij 끝"]);
});
test("줄 수를 늘리지 않고 마지막 줄에 단어 하나만 남는 것을 막는다", () => {
  const text = "새 기능 적어 두면 일주일 치 초안이 나옴";
  expect(wrapWords(text, 20, count)).toEqual(["새 기능 적어 두면 일주일 치 초안이", "나옴"]);
  expect(balanceWords(text, 20, count)).toEqual(["새 기능 적어 두면", "일주일 치 초안이 나옴"]);
  expect(balanceWords("짧은 문구", 20, count)).toEqual(["짧은 문구"]);
  expect(balanceWords("abcdefgh", 3, count)).toEqual(["abc", "def", "gh"]);
});
test("빈 문구는 빈 줄 하나로 둔다", () => {
  expect(wrapWords("  ", 6, count)).toEqual([""]);
});
