"use client";

import { stamp } from "@/lib/studio";
import { milestoneText } from "@/lib/milestones";
import { Action, Card, Form, field, muted, panel, row, twins, useSpace } from "./shared";

export function Milestones() {
  const { s, brand, worker } = useSpace();
  const list = s.milestones ?? [];
  const nameOf = (m: (typeof list)[number]) => `${m.metric} ${m.target}건 목표 · ${m.start} ~ ${m.end}`;
  const active = list.filter((m) => m.status === "달성" || m.status === "확인 중");
  if (!brand.owner && !active.length) return null;
  return (
    <section className={panel}>
      <h2>목표 달성 소재</h2>
      <p className={muted}>프로젝트의 추적 링크를 거쳐 같은 탭에서 발생한 이벤트를 한국 시간으로 집계합니다. 한 사람이 여러 번 포함될 수 있습니다.</p>
      {brand.owner && (
        <details className="space-y-3">
          <summary className="disclosure">목표 추가</summary>
          <Form op="목표 등록" button="목표 등록" reset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>집계 항목<select className={field} name="metric"><option>가입</option><option>방문</option></select></label>
              <label>목표 건수<input className={field} name="target" type="number" min="1" max="1000000000" required /></label>
              <label>집계 시작일<input className={field} name="start" type="date" required /></label>
              <label>집계 종료일<input className={field} name="end" type="date" required /></label>
            </div>
          </Form>
        </details>
      )}
      {brand.owner && active.some((m) => m.status === "확인 중") && (
        <div className={row}>
          <Action op="목표 확인">지금 집계</Action>
          <p className={muted}>{worker ? "매시간 자동으로 확인합니다." : "지금 집계를 눌러 최신 기록을 확인하세요."}</p>
        </div>
      )}
      {active.map((m) => {
        const name = nameOf(m);
        return <Card key={m.id} name={name + twins(active, nameOf)(m)} className="space-y-2 border-t border-line pt-3">
          <h3>{name}</h3>
          {m.checked && <p className={muted}>{stamp(m.checked)} 기준 · {m.count}건</p>}
          {m.status === "달성" && <p>{milestoneText(m)}</p>}
          {brand.owner && (m.status === "달성" ? (
            <Form op="목표 소재 저장" data={{ id: m.id }} button="소재로 저장"
              secondary={<Action op="목표 닫기" data={{ id: m.id }}>제안 닫기</Action>}>
              <label className={row}><input type="checkbox" name="confirm" required />공개할 수치를 확인했습니다.</label>
            </Form>
          ) : <Action op="목표 닫기" data={{ id: m.id }}>집계 중단</Action>)}
        </Card>;
      })}
      {list.length > active.length && (
        <details>
          <summary className="disclosure">지난 목표 {list.length - active.length}개</summary>
          {list.filter((m) => !active.includes(m)).map((m) => (
            <p className={muted} key={m.id}>{m.start} ~ {m.end} · {m.metric} {m.target}건 목표 · {m.count ?? 0}건 · {m.status}</p>
          ))}
        </details>
      )}
    </section>
  );
}
