import { expect, test } from "vitest";
import { fitWords, wrapWords } from "./wrap";

const count = (line: string) => [...line].length;

test("단어 중간에서 줄을 바꾸지 않는다", () => {
  expect(wrapWords("혼자 만드는 사람은 알리는 일도 혼자 해요.", 16, count)).toEqual(["혼자 만드는 사람은 알리는", "일도 혼자 해요."]);
});
test("한 줄보다 긴 단어만 글자 단위로 나눈다", () => {
  expect(wrapWords("주소 abcdefghij 끝", 6, count)).toEqual(["주소", "abcdef", "ghij 끝"]);
});
test("빈 문구는 빈 줄 하나로 둔다", () => {
  expect(wrapWords("  ", 6, count)).toEqual([""]);
});
test("줄 수를 넘으면 글자 크기를 줄여 문구를 모두 넣는다", () => {
  const measure = (line: string, size: number) => count(line) * size * 0.9;
  const long = Array(9).fill("일곱글자단어임").join(" ");
  expect(long).toHaveLength(71);
  expect(wrapWords(long, 892, (line) => measure(line, 76))).toHaveLength(9);
  const { size, lines } = fitWords(long, 892, 8, 76, measure);
  expect(size).toBeLessThan(76);
  expect(lines.length).toBeLessThanOrEqual(8);
  expect(lines.join(" ")).toBe(long);
  expect(fitWords("짧은 문구", 892, 8, 76, measure)).toEqual({ size: 76, lines: ["짧은 문구"] });
});
