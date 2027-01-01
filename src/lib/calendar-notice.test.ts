import { expect, test } from "vitest";
import { calendarNotice, firstLine } from "./calendar-notice";
import { emptyContent, instant, type Post } from "./studio";

const post = (change: Partial<Post> = {}): Post => ({
  ...emptyContent("2027-01-01"),
  id: "p",
  author: "a",
  source: "",
  why: "",
  revision: 0,
  history: [],
  status: "예약",
  account: "1",
  date: "2027-01-01",
  time: "22:45",
  text: "첫 줄",
  ...change,
});
const at = instant(post());
const open = { paused: false, limits: {} };

test("시각이 막 지난 글은 경고하지 않고 5분이 지나면 경고한다", () => {
  expect(calendarNotice(post(), open, at + 60000, true)).toEqual({ message: "곧 올라갑니다. 1~2분 걸립니다.", warn: false });
  expect(calendarNotice(post(), open, at + 5 * 60000, true)).toMatchObject({ warn: true });
  expect(calendarNotice(post({ status: "게시 중" }), open, at + 60000, true).warn).toBe(false);
});
test("동영상 준비는 안내로, 게시 실패 뒤 재시도는 경고로 보여 준다", () => {
  const preparing = { container: "c", attempts: 0, error: "동영상을 준비하고 있습니다." };
  expect(calendarNotice(post(preparing), open, at + 10 * 60000, true)).toEqual({ message: preparing.error, warn: false });
  const failed = { container: "c", attempts: 1, error: "게시하지 못했습니다. 다시 시도할 예정입니다." };
  expect(calendarNotice(post(failed), open, at + 60000, true)).toEqual({ message: failed.error, warn: true });
});
test("같은 채널이 요청 한도에 걸리면 올라갈 시각을 알린다", () => {
  const limited = { paused: false, limits: { threads: at + 30 * 60000 } };
  expect(calendarNotice(post(), limited, at + 60000, true).message).toBe("요청 한도에 걸려 2027-01-01 23:15 이후에 올라갑니다.");
  expect(calendarNotice(post({ channel: "인스타그램" }), limited, at + 60000, true).warn).toBe(false);
  expect(calendarNotice(post(), limited, at + 31 * 60000, true).message).not.toContain("한도");
});
test("기다려도 올라가지 않는 이유를 먼저 알린다", () => {
  expect(calendarNotice(post({ account: undefined }), open, at + 60000, true).message).toContain("계정 연결");
  expect(calendarNotice(post(), { ...open, paused: true }, at + 60000, true).message).toContain("정지");
  expect(calendarNotice(post(), open, at + 60000, false).warn).toBe(true);
  expect(calendarNotice(post({ status: "실패", error: "계정 재연결 필요" }), open, at, true).message).toBe("실패 · 계정 재연결 필요");
});
test("본문은 첫 줄만 보여 주고 길면 줄임표를 붙인다", () => {
  expect(firstLine("첫 줄\n둘째 줄")).toBe("첫 줄");
  expect(firstLine("가".repeat(33))).toBe("가".repeat(32) + "…");
});
