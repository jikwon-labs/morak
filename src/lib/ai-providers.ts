export const aiProviders = ["claude", "openai", "codex"] as const;
export type AiProvider = typeof aiProviders[number];
export const aiLabels = {
  claude: "Claude API 키",
  openai: "OpenAI API 키",
  codex: "Codex 액세스 토큰",
} as const;

/** 키 대신 저장하는 표시. 이 컴퓨터에 로그인된 Claude Code로 보내며 인증 정보는 모락이 받거나 저장하지 않는다. */
export const CLAUDE_CODE = "claude-code";
/** Claude 구독 토큰. 앱이 모으거나 저장할 수 없어 등록을 막는다. */
export const isClaudeSubscription = (key: string) => key.startsWith("sk-ant-oat");

/** 접속이 없을 때 자동 AI를 멈추기까지 기다릴 날짜. 0이면 멈추지 않는다. */
export const idleDays = [3, 7, 14, 30, 0] as const;
export const DEFAULT_IDLE_DAYS = 14;

export const generationActions = [
  "시작",
  "일주일 초안",
  "소재로 만들기",
  "출시 묶음 만들기",
  "긴 글 나누기",
  "다시 쓰기",
  "목적별 다시 쓰기",
  "검색어로 만들기",
  "다시 만들기",
  "모두 다시 만들기",
  "질문",
];
