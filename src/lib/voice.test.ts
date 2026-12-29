import { expect, test } from "vitest";
import { joinShortLines, voice } from "./voice";

test("반말은 스레드에만 쓰고 인스타그램은 고른 말투를 지킨다", () => {
  const both = voice("전문적으로", ["스레드", "인스타그램"], true);
  expect(both).toContain("반말로 씁니다");
  expect(both).toContain("인스타그램 글: 조건과 동작을 정확한 말로");
  expect(both).toContain("표로 들어가.");
  expect(both).not.toContain("표로 정리합니다");
  const instagram = voice("전문적으로", ["인스타그램"], true);
  expect(instagram).toBe(voice("전문적으로", ["인스타그램"]));
  expect(instagram).not.toContain("한 줄에 한 문장");
});

test("스레드를 쓸 때만 줄을 나누게 하고 말투를 고르지 않으면 자료의 끝맺음을 따른다", () => {
  expect(voice("담백하게", ["스레드"])).toContain("한 줄에 한 문장");
  expect(voice("담백하게", ["스레드"])).not.toContain("채널: 인스타그램");
  expect(voice(null, ["스레드"])).toContain("자료에 쓰인 끝맺음을 따라");
  expect(voice(null, ["스레드"], true)).not.toContain("자료에 쓰인 끝맺음을 따라");
});

test("문장 중간에 낱말 하나만 남은 줄은 붙이고 끝난 문장과 주소는 그대로 둔다", () => {
  expect(joinShortLines("모아일지는\n하루 기록을 묶어 찾는 앱입니다.")).toBe("모아일지는 하루 기록을 묶어 찾는 앱입니다.");
  expect(joinShortLines("어느 화분에 물 줬는지\n헷갈렸대.\n\n기록이 있었어.")).toBe("어느 화분에 물 줬는지 헷갈렸대.\n\n기록이 있었어.");
  for (const text of ["다 지웠습니다.\n폴더를요.", "여기서 볼 수 있어요\nhttps://example.com", "첫 줄입니다\n\n끝"]) expect(joinShortLines(text)).toBe(text);
});
