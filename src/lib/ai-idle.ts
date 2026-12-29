import "server-only";
import type { Tx } from "./db";
import { DEFAULT_IDLE_DAYS } from "./ai-providers";
import type { Studio } from "./studio";

export const VISIT = "접속";
export type Idle = { days: number; since: string };

/** 사람이 남긴 마지막 기록이 설정한 기간보다 오래됐는지 본다. 자동 작업이 남긴 기록은 세지 않는다. */
export async function aiIdle(sql: Tx, brand: string, { aiIdleDays: days = DEFAULT_IDLE_DAYS, aiIdleTeam = false }: Studio): Promise<Idle | undefined> {
  if (!days) return;
  const [row] = await sql<{ since: string; idle: boolean }[]>`
    select at::text as since, at <= statement_timestamp() - make_interval(days => ${days}) as idle from (
      select coalesce(
        (select a.at from private.activity a
          join private.access m on m.brand=a.brand and m.person=a.person
          where a.brand=b.id and (m.owner or ${aiIdleTeam}) order by a.at desc limit 1),
        b.created_at) as at
      from public.brand b where b.id=${brand}
    ) last`;
  if (row?.idle) return { days, since: row.since };
}

/** 한 사람의 접속은 한 시간에 한 번만 남긴다. */
export async function recordVisit(sql: Tx, brand: string, user: string) {
  await sql`insert into private.activity(brand,person,action)
    select ${brand},${user},${VISIT} where not exists (
      select 1 from private.activity where brand=${brand} and person=${user} and at>statement_timestamp()-interval '1 hour')`;
}
