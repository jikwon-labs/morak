/** 프로젝트 안의 화면 이름. 메뉴와 탭 제목이 함께 쓴다. */
export const pageNames = {
  inbox: "댓글·메시지",
  campaigns: "광고와 협업",
  home: "프로젝트",
  drafts: "초안 검토",
  materials: "소재함",
  excluded: "제외한 콘텐츠",
  calendar: "캘린더",
  past: "지난 게시물",
  write: "직접 작성",
  stats: "통계",
  ga4: "GA4",
  gsc: "Search Console",
  advice: "인사이트",
  links: "추적 링크",
  threads: "스레드",
  instagram: "인스타그램",
  member: "팀원 활동",
  memory: "AI 메모리",
  settings: "프로젝트 설정",
  account: "계정 설정",
} as const;
export type Page = keyof typeof pageNames;
export const pageOf = (view: unknown): Page => (typeof view === "string" && Object.hasOwn(pageNames, view) ? (view as Page) : "home");
