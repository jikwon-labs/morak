import { instant, postStatusLabel, providerOf, stamp, type Post, type Studio } from "./studio";

export type CalendarNotice = { message: string; warn: boolean };

const warn = (message: string): CalendarNotice => ({ message, warn: true });
const wait = (message: string): CalendarNotice => ({ message, warn: false });

/** 캘린더 위에 띄우는 안내. 예약 작업은 1분마다 돌므로 시각이 막 지난 글은 경고하지 않는다. */
export function calendarNotice(p: Post, s: Pick<Studio, "paused" | "limits">, now: number, worker: boolean): CalendarNotice {
  if (p.status === "게시 중") return wait("지금 올리고 있습니다.");
  if (p.status !== "예약") return warn([postStatusLabel(p.status), p.error].filter(Boolean).join(" · "));
  if (!p.account) return warn("계정 연결 후 다시 승인해 주세요.");
  if (s.paused) return warn("예약이 정지되어 올리지 않았습니다. 예약을 재개하면 올라갑니다.");
  if (!worker) return warn("자동 게시 설정이 없어 올리지 못했습니다.");
  const limit = s.limits[providerOf(p.channel)] ?? 0;
  if (limit > now) return warn("요청 한도에 걸려 " + stamp(new Date(limit).toISOString()) + " 이후에 올라갑니다.");
  // 워커는 동영상을 준비하는 동안에도 error 에 안내를 적고 시도 횟수를 0 으로 되돌린다.
  if (p.error) return p.container && !p.attempts ? wait(p.error) : warn(p.error);
  if (now - instant(p) < 5 * 60000) return wait("곧 올라갑니다. 1~2분 걸립니다.");
  return warn("예약한 시각이 지났는데 아직 올라가지 않았습니다.");
}
export function firstLine(text: string) {
  const line = text.trim().split("\n")[0];
  return line.length > 32 ? line.slice(0, 32) + "…" : line;
}
