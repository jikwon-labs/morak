import { z } from "zod";
import { ensure } from "./input";
import type { Post, Studio } from "./studio";

export type Episode = { topic: string; postId?: string };
export type Series = { id: string; title: string; interval: number; episodes: Episode[] };

// 기획 단계의 질문만 제안한다. 실제 사례와 게시 일정은 사용자가 정한다.
export const formats = {
  "개발 일지": {
    interval: 7,
    topics: ["처음 해결하려던 불편", "첫 시제품에서 막힌 곳", "사용자 반응을 보고 바꾼 점", "다음 버전에서 확인할 가설"],
  },
  "사용법": {
    interval: 3,
    topics: ["처음 시작할 때 필요한 준비", "예시 하나로 따라 해 보기", "자주 막히는 단계와 해결 방법", "반복 작업을 줄이는 팁"],
  },
  "사용자 이야기": {
    interval: 7,
    topics: ["사용 전에는 어떻게 일했나요?", "어떤 계기로 처음 써 봤나요?", "가장 자주 쓰는 기능은 무엇인가요?", "아직 불편한 점은 무엇인가요?"],
  },
};

export function suggestSeries(title: string, format: keyof typeof formats) {
  const { interval, topics } = formats[format];
  return { interval, episodes: topics.map((topic) => ({ topic: title.trim() + " · " + topic })) };
}

const input = z.object({
  title: z.string().trim().min(1).max(60),
  interval: z.coerce.number().int().min(1).max(365),
  topics: z.array(z.string().trim().min(1).max(160)).min(1),
  links: z.array(z.string()),
});

// 회차의 배열 순서만 저장한다. 게시 상태와 일정은 연결된 글에서 매번 읽는다.
export function saveSeries(s: Studio, id: string, form: FormData) {
  const { title, interval, topics, links } = input.parse({
    title: form.get("title"), interval: form.get("interval"), topics: form.getAll("topic"), links: form.getAll("postId"),
  });
  ensure(topics.length === links.length);
  const posts = new Set(s.posts.map((p) => p.id));
  const linked = new Set<string>();
  const episodes = topics.map((topic, index) => {
    const postId = links[index];
    if (!postId) return { topic };
    ensure(posts.has(postId), "연결할 글이 이 프로젝트에 없습니다.");
    ensure(!linked.has(postId), "같은 글은 한 연재에서 한 회차에만 연결해 주세요.");
    linked.add(postId);
    return { topic, postId };
  });
  const plan = { title, interval, episodes };
  if (id) {
    const original = s.series?.find((item) => item.id === id);
    ensure(original, "연재를 찾을 수 없습니다.");
    Object.assign(original, plan);
  } else {
    (s.series ??= []).unshift({ id: crypto.randomUUID(), ...plan });
  }
}

export function seriesProgress(plan: Series, posts: ReadonlyMap<string, Post>) {
  const rows = plan.episodes.map(({ topic, postId }) => ({ topic, post: postId ? posts.get(postId) : undefined }));
  const done = rows.filter(({ post }) => post?.status === "게시됨").length;
  const next = rows.findIndex(({ post }) => post?.status !== "게시됨");
  return { rows, done, next };
}
