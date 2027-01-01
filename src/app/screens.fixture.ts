import type { Space } from "@/lib/db";
import { initial, type Note, type Post } from "@/lib/studio";
import type { Props } from "./(app)/projects/[id]/shared";

/** 화면 검사에 쓰는 예시 프로젝트. 같은 버튼이 여러 번 나오도록 목록마다 두 개 이상 넣는다. */
const ME = "11111111-1111-4111-8111-111111111111";
const MATE = "22222222-2222-4222-8222-222222222222";
const BRAND = "33333333-3333-4333-8333-333333333333";
const NOW = Date.parse("2027-01-05T12:00:00+09:00");

function post(id: string, change: Partial<Post> = {}): Post {
  return {
    id, channel: "스레드", text: id + " 글의 첫 줄입니다.\n둘째 줄입니다.", date: "2027-01-07", time: "10:00", kind: "새 기능",
    image: "", alt: "", ai: false, status: "초안", author: ME, source: "소재함의 메모", why: "새 기능을 알립니다.", revision: 1, history: [],
    ...change,
  };
}
function note(id: string, change: Partial<Note> = {}): Note {
  return { id, kind: "있었던 일", text: id + " 내용입니다.", image: "", reason: "", author: ME, at: "2027-01-04T01:00:00Z", ...change };
}
const metrics = { views: 120, replies: 7, at: "2027-01-04T01:00:00Z" };
const long = "긴 글의 문단입니다. 겪은 일을 자세히 적었습니다. ".repeat(10);
const social = { handle: "morak_test", expires: "2027-03-01T00:00:00Z", remote: "1" };

const space: Space = {
  ai: false,
  aiProvider: "claude",
  aiManagement: {
    ready: true, codexReady: false, claudeCodeReady: false, claudeCode: false, oldToken: false, limit: 5_000_000, runs: null,
    usage: [{ person: ME, provider: "claude", requests: 3, tokens: 1200, spent: 1000, held: 0 }],
  } as Space["aiManagement"],
  inbox: ["질문", "불만", "불만", "불만"].map((category, i) => ({
    id: "inbox-" + i, provider: i ? "threads" : "instagram", kind: i ? "답글" : "DM", sender: "손님" + i, body: i + "번째 문의입니다.", reply: "",
    category, created: "2027-01-05T02:00:00Z", resolved: false, outcome: null, blocked: false, sent: null,
  })),
  previews: [{ id: "preview-1", post: "공유한 초안", body: "본문" }],
  feedback: [{ post: "공유한 초안", body: "더 짧게 써 주세요.", sentence: 0 }],
  now: NOW,
  user: ME,
  brand: { id: BRAND, name: "영수증 앱", features: "영수증을 정리하는 앱입니다.", mood: "담백하게", link_url: "https://example.com/", owner: true, createdDate: "2026-12-01" },
  s: {
    ...initial(),
    banned: "최고",
    feeds: ["https://example.com/a.atom", "https://example.com/b.atom"],
    posts: [
      post("공유한 초안"),
      post("이미지가 필요한 초안", { channel: "인스타그램", history: ["이전"] }),
      post("연속 초안", { parts: [{ text: "첫 글", quote: "원문 첫 대목" }, { text: "둘째 글", quote: "원문 둘째 대목" }], link: "https://example.com/blog" }),
      post("출시 초안", { launch: { id: "launch", step: "티저", date: "2027-01-10", review: "2027-01-09" } }),
      post("제외한 글 하나", { status: "제외", reason: "비슷한 글이 있음" }),
      post("제외한 글 둘", { status: "제외", reason: "너무 김" }),
      post("예약한 글", { status: "예약", time: "14:00" }),
      post("실패한 글", { status: "실패", error: "응답 오류" }),
      post("확인할 글", { status: "확인 불가", date: "2027-01-04" }),
      post("올린 글", { status: "게시됨", published: "2027-01-04T02:00:00Z", date: "2027-01-04", remote: "r1", account: "1", latest: metrics, snapshot: metrics }),
      post("올린 사진", {
        status: "게시됨", published: "2026-12-30T02:00:00Z", date: "2026-12-30", channel: "인스타그램", remote: "r2", image: "/media/a", alt: "영수증 화면",
        latest: metrics, snapshot: metrics,
      }),
    ],
    notes: [note("새 기능 메모"), note("긴 메모", { text: long, link: "https://example.com/blog" })],
    memory: [note("말투 메모", { kind: "말투" }), note("표현 메모", { kind: "표현" })],
    suggestions: [note("제안 하나", { kind: "표현", reason: "세 번 고침" }), note("제안 둘", { kind: "표현", reason: "두 번 고침" })],
    notices: [{ id: "notice", topic: "게시", text: "글을 올렸습니다.", at: "2027-01-05T01:00:00Z", page: "past" }],
    reports: [note("리포트", { kind: "월간" })],
    advice: [note("답변 하나", { kind: "질문" }), note("답변 둘", { kind: "질문" })],
    strategies: [note("전략", { kind: "기능 이해", reason: "답글이 많음" })],
    series: [
      { id: "s1", title: "개발 일지", interval: 7, episodes: [{ topic: "처음", postId: "올린 글" }, { topic: "다음" }] },
      { id: "s2", title: "사용법", interval: 3, episodes: [{ topic: "준비" }] },
    ],
    milestones: [
      { id: "m1", metric: "가입", target: 10, start: "2027-01-01", end: "2027-01-31", status: "확인 중" },
      { id: "m2", metric: "방문", target: 50, start: "2027-01-01", end: "2027-01-31", status: "달성", count: 51, checked: "2027-01-05T01:00:00Z" },
      { id: "m3", metric: "방문", target: 90, start: "2027-01-01", end: "2027-01-31", status: "달성", count: 91, checked: "2027-01-05T01:00:00Z" },
    ],
    servicePage: {
      url: "https://example.com/", at: "2027-01-05T01:00:00Z", watching: false, lines: ["사진으로 정리합니다.", "월 9,900원입니다."],
      changes: [{ kind: "가격", before: ["월 4,900원"], after: ["월 9,900원"] }],
    },
    campaigns: ["봄 캠페인", "여름 캠페인"].map((name) => ({ id: name, name, budget: 10000, goal: 1000, active: false, spent: 0, results: 0 })),
    creators: ["채널 하나", "채널 둘"].map((name) => ({ id: name, name, code: "A1", url: "https://example.com/c", stage: "후보", text: "" })),
    dashboard: {
      threads: [{ label: "팔로워", value: 20 }],
      gsc: [
        { label: "영수증 정리", value: 90, extra: 1, previous: 40, group: "검색어" },
        { label: "가계부 추천", value: 60, extra: 1, previous: 20, group: "검색어" },
        { label: "2027-01-01", value: 4, group: "날짜별 클릭" },
        { label: "2027-01-02", value: 6, group: "날짜별 클릭" },
      ],
      ga4: [
        { label: "2027-01-03", value: 4, extra: 1, group: "날짜별 방문 / 가입" },
        { label: "2027-01-04", value: 9, extra: 2, group: "날짜별 방문 / 가입" },
      ],
    },
  },
  version: 1,
  members: [
    { person: ME, owner: true, email: "me@example.com", label: "지원" },
    { person: MATE, owner: false, email: "mate@example.com", label: "mate@example.com" },
  ],
  invites: ["a", "b"].map((name) => ({ token: name, email: name + "@example.com", expires: "2027-01-09" })),
  history: [{ person: ME, action: "초안 저장", at: "2027-01-05 01:00:00+00" }],
  accounts: [
    { ...social, provider: "threads", problem: null, scopes: "threads_manage_replies,threads_keyword_search" },
    { ...social, provider: "instagram", problem: "다시 연결해 주세요.", scopes: "instagram_manage_comments,instagram_manage_messages" },
  ],
  links: ["기능 안내", "가입 안내"].map((label) => ({
    id: label, destination: "https://example.com/?utm_content=1", label, listed: true, clicks: 3, visits: 2, signups: 1, purchases: 0, revenue: [],
  })),
  revenueKey: true,
  revenueReady: true,
  profile: { name: "지원", display: "", email: "me@example.com", topics: ["게시"], projects: [BRAND] },
  personal: { draft: null, seen: null },
};

export const example: Omit<Props, "view"> = {
  ...space,
  projects: [
    { id: BRAND, name: "영수증 앱", waiting: 4, failed: 2 },
    { id: "44444444-4444-4444-8444-444444444444", name: "둘째 앱", waiting: 3, failed: 0 },
  ],
  connectError: false,
  worker: true,
  mail: true,
  videoReady: true,
  available: ["threads", "instagram", "ga4", "gsc"],
  member: ME,
};
