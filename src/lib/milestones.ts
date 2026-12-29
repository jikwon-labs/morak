import { z } from "zod";
import type { Tx } from "./db";
import { ensure } from "./input";
import { dateOf, notify, type Studio } from "./studio";

const goal = z.object({
  metric: z.enum(["가입", "방문"]),
  target: z.coerce.number().int().positive().max(1_000_000_000),
  start: z.iso.date(),
  end: z.iso.date(),
});

export type Milestone = z.infer<typeof goal> & {
  id: string;
  count?: number;
  checked?: string;
  status: "확인 중" | "달성" | "저장" | "닫힘" | "종료";
};

export function addMilestone(s: Studio, input: unknown) {
  const data = goal.parse(input);
  ensure(data.start <= data.end && data.start >= "0001-01-01", "집계 시작일과 종료일을 확인해 주세요.");
  const id = [data.metric, data.target, data.start, data.end].join("/");
  const list = s.milestones ??= [];
  ensure(!list.some((item) => item.id === id), "같은 기간과 수치로 등록한 목표가 있습니다.");
  list.unshift({ ...data, id, status: "확인 중" });
}

export async function checkMilestones(sql: Tx, brand: string, s: Studio) {
  const today = dateOf();
  const pending = s.milestones?.filter((m) => m.status === "확인 중" && m.start <= today);
  if (!pending?.length) return;
  const periods = pending.map((m) => ({
    id: m.id, kind: m.metric === "가입" ? "sign_up" : "visit", first_day: m.start, last_day: m.end,
  }));
  // 같은 탭에서 추적된 이벤트 건수다. 날짜의 양 끝은 한국 시간으로 계산한다.
  const rows = await sql<{ id: string; total: number }[]>`
    select p.id, count(*)::int as total
    from jsonb_to_recordset(${JSON.stringify(periods)}::text::jsonb)
      as p(id text, kind text, first_day date, last_day date)
    join private.tracking t on t.brand=${brand}
    join private.conversion c on c.link=t.id and c.kind=p.kind
      and c.created >= (p.first_day::timestamp at time zone 'Asia/Seoul')
      and c.created < ((p.last_day + 1)::timestamp at time zone 'Asia/Seoul')
      and c.created <= now()
    group by p.id`;
  const totals = new Map(rows.map((r) => [r.id, r.total]));
  for (const m of pending) {
    m.checked = new Date().toISOString();
    m.count = totals.get(m.id) ?? 0;
    if (m.count >= m.target) {
      m.status = "달성";
      notify(s, "소재", m.metric + " 목표를 달성했습니다. 공개할 수치를 확인해 주세요.", "materials", "milestone-" + m.id);
    } else if (m.end < today) m.status = "종료";
  }
}

export function milestoneText(m: Milestone) {
  const end = m.checked && dateOf(m.checked) < m.end ? dateOf(m.checked) : m.end;
  return m.start + " ~ " + end + " · 추적 링크를 통한 " + m.metric + " 이벤트 " + m.count + "건";
}
