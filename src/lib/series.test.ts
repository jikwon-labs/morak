import { expect, test } from "vitest";
import { emptyContent, initial, type Post } from "./studio";
import { saveSeries, seriesProgress, suggestSeries } from "./series";

function post(id: string, status: Post["status"]): Post {
  return {
    ...emptyContent("2027-02-01"), id, status, author: "user", source: "일지", text: id, revision: 0, why: "", history: [],
    date: "2027-02-05", time: "17:30", account: "account",
  };
}

function fields(ids: string[], interval = "7") {
  const data = new FormData();
  data.set("title", "개발 일지");
  data.set("interval", interval);
  for (const id of ids) {
    data.append("topic", id || "사용자 반응");
    data.append("postId", id);
  }
  return data;
}

test("주제와 형식에 맞춰 회차와 발행 간격을 제안한다", () => {
  const dev = suggestSeries("사진 앱", "개발 일지");
  const guide = suggestSeries("사진 앱", "사용법");
  expect(dev.interval).toBe(7);
  expect(guide.interval).toBe(3);
  expect(dev.episodes[0].topic).toContain("사진 앱");
  expect(new Set(dev.episodes.map((e) => e.topic)).size).toBe(4);
  expect(guide.episodes).not.toEqual(dev.episodes);
});

test("회차를 옮겨도 예약 글, 게시 기록, 다른 연재는 바뀌지 않는다", () => {
  const s = initial();
  s.posts = [post("첫 글", "게시됨"), post("예약 글", "예약"), post("새 글", "초안")];
  const before = structuredClone(s.posts);
  saveSeries(s, "", fields(["첫 글", "예약 글", "새 글"]));
  const plan = s.series![0];
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  expect(seriesProgress(plan, posts)).toMatchObject({ done: 1, next: 1 });
  saveSeries(s, "", fields([""]));
  const other = structuredClone(s.series![0]);
  saveSeries(s, plan.id, fields(["첫 글", "", "새 글", "예약 글"], "3"));
  expect(s.series![0]).toEqual(other);
  expect(s.posts).toEqual(before);
  expect(plan.interval).toBe(3);
  const { rows, next } = seriesProgress(plan, posts);
  expect(rows[next].topic).toBe("사용자 반응");
  expect(rows.at(-1)?.post).toEqual(before[1]);
  expect(rows[1].post).toBeUndefined();
});

test("게시가 확인된 회차만 세고, 모두 게시하면 다음 주제가 없다", () => {
  const s = initial();
  const p = post("회고", "확인 불가");
  s.posts.push(p);
  saveSeries(s, "", fields([p.id]));
  const progress = () => seriesProgress(s.series![0], new Map([[p.id, p]]));
  expect(progress()).toMatchObject({ done: 0, next: 0 });
  p.status = "게시됨";
  expect(progress()).toMatchObject({ done: 1, next: -1 });
});

test("다른 프로젝트 글, 중복 연결, 잘못된 회차와 간격은 기존 계획에 반영하지 않는다", () => {
  const s = initial();
  s.posts = [post("일지", "예약")];
  saveSeries(s, "", fields(["일지"]));
  const id = s.series![0].id;
  const original = structuredClone(s);
  const mismatch = fields(["일지"]);
  mismatch.delete("postId");
  for (const form of [fields(["외부"]), fields(["일지", "일지"]), fields([]), fields(["일지"], "0"), fields(["일지"], "1.5"), mismatch])
    expect(() => saveSeries(s, id, form)).toThrow();
  expect(() => saveSeries(s, "없는 연재", fields([""]))).toThrow();
  expect(s).toEqual(original);
});
