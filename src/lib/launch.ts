import { addDays, clearDelivery, day, dateOf, sentences, type Post, type Studio } from "./studio";

export const launchSteps = ["티저", "출시 소개", "활용 팁"] as const;
export type LaunchStep = (typeof launchSteps)[number];
/** review 에는 본문을 확인하기 전까지 바뀌기 전 출시일을 남긴다. */
export type Launch = { id: string; step: LaunchStep; date: string; review?: string };

const offsets: Record<LaunchStep, number> = { 티저: -3, "출시 소개": 0, "활용 팁": 3 };
const aims: Record<LaunchStep, string> = {
  티저: "출시 전에 올립니다. 출시일과 그날부터 할 수 있는 동작 하나를 알리고, 아직 쓸 수 없다고 밝힙니다. 불편했던 점과 만든 이유는 원문에 적혀 있을 때만 씁니다.",
  "출시 소개": "출시 당일에 올립니다. 오늘 출시했다는 사실과 무엇을 할 수 있는지, 원문에 있는 사용 방법을 소개합니다.",
  "활용 팁": "출시 후에 올립니다. 이미 출시한 기능을 쓰는 구체적인 방법 하나를 원문에서 골라 순서대로 설명합니다.",
};
export const dateLabel = (date: string) => +date.slice(5, 7) + "월 " + +date.slice(8) + "일";
export const launchAim = ({ step, date }: Launch) => step + ". " + aims[step] + " 출시일은 " + dateLabel(date) + "입니다.";

/** 출시까지 사흘이 안 남았으면 내일부터 올린다. 출시 전날도 지났으면 티저는 뺀다. */
export function launchPlan(date: string, today = dateOf()) {
  return launchSteps.flatMap((step) => {
    const planned = addDays(date, offsets[step]);
    const at = planned > today ? planned : addDays(today, 1);
    return step === "티저" && at >= date ? [] : [{ step, date: at }];
  });
}

/** AI가 연결되기 전에는 출시일과 원문에 있는 문장만 쓴다. */
export function launchCopy({ step, date }: Launch, source: string, limit: number) {
  const lines = sentences(source.trim()).map((line) => line.trim());
  const usage = lines.filter((line) => /수 있|눌러|사용|활용|방법|하세요|보세요/.test(line));
  const [opening, body] =
    step === "티저" ? [dateLabel(date) + " 출시 예정입니다.", lines.slice(0, 1)]
      : step === "출시 소개" ? ["오늘 출시했습니다.", lines]
        : ["이렇게 활용해 보세요.", usage.length ? usage : lines];
  let text = opening;
  for (const [i, line] of body.entries()) {
    const next = text + (i ? "\n" : "\n\n") + line;
    if (next.length > limit) break;
    text = next;
  }
  return text === opening ? "" : text;
}

/** 본문에 적힌 날짜는 출시일이거나 원문에 있는 날짜여야 한다. */
export function launchDatesMatch(text: string, { date }: Launch, source: string) {
  const dates = (value: string) => [...value.matchAll(/(\d{1,2})월\s*(\d{1,2})일/g)].map(([, m, d]) => +m + "월 " + +d + "일");
  const known = [dateLabel(date), ...dates(source)];
  return dates(text).every((label) => known.includes(label));
}

export function launchIssue({ launch, date }: Pick<Post, "launch" | "date">) {
  if (!launch) return "";
  if (launch.review) return "출시일이 바뀌었습니다. 본문과 게시일을 확인해 주세요.";
  if (launch.step === "티저") return date < launch.date ? "" : "티저는 출시일 전으로 게시일을 잡아 주세요.";
  return date >= launch.date ? "" : launch.step + " 글은 출시일부터 게시할 수 있습니다.";
}

// 출시일과의 간격을 유지해 게시일을 옮긴다. 본문과 이미 게시한 글은 바꾸지 않는다.
export function changeLaunchDate(s: Studio, id: string, date: string) {
  let changed = 0, published = 0;
  for (const p of s.posts) {
    if (p.launch?.id !== id || p.launch.date === date) continue;
    if (!["초안", "예약", "직접 하기", "실패", "제외"].includes(p.status)) {
      published++;
      continue;
    }
    const { date: old, review = old } = p.launch;
    p.date = addDays(p.date, (Date.parse(date) - Date.parse(old)) / day);
    p.launch = { ...p.launch, date, review: review === date ? undefined : review };
    if (p.status === "제외") continue;
    if (p.status !== "초안") {
      p.status = "초안";
      clearDelivery(p);
    }
    changed++;
  }
  return { changed, published };
}
