"use client";

import { useState, useTransition } from "react";
import { quietButton } from "@/app/styles";
import { stamp } from "@/lib/studio";
import { Action, muted, panel, row, useSpace } from "./shared";
import { pageMaterials } from "./quality-actions";

export function PageMaterials() {
  const { brand, version, s, worker, pending: saving } = useSpace();
  const [pending, start] = useTransition();
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState("");
  const url = brand.link_url;
  const page = s.servicePage?.url === url ? s.servicePage : undefined;
  function read() {
    start(async () => {
      const result = await pageMaterials(brand.id, version).catch(() => ({
        error: "페이지 응답을 받지 못했습니다. 다시 시도해 주세요.",
      }));
      setError(result.error);
    });
  }
  function sentence(text: string) {
    const saved = s.notes.some((note) => note.text === text);
    return (
      <div className={row + " justify-between border-t border-line pt-2"} key={text}>
        <p>{text}</p>
        <Action op="페이지 문장 저장" disabled={saved || pending} data={{ text }}>
          {saved ? "저장됨" : "이 문장 저장"}
        </Action>
      </div>
    );
  }
  return (
    <section className={panel + " wrap-anywhere"}>
      <h2>서비스 페이지에서 소재 찾기</h2>
      {url ? (
        <>
          <p className={muted}>{url}</p>
          <p className={muted}>처음 읽은 내용을 기준으로 가격, 출시 상태, 기능을 비교합니다. 직접 저장한 문장만 소재로 씁니다.</p>
          <div className={row}>
            <button className={quietButton} type="button" disabled={pending || saving} onClick={read}>
              {pending ? "읽는 중" : "서비스 페이지 읽기"}
            </button>
            {page && brand.owner && (
              <Action op="페이지 자동 확인" disabled={pending} data={{ enabled: page.watching ? "0" : "1" }}>
                {page.watching ? "자동 확인 끄기" : "매시간 자동 확인 켜기"}
              </Action>
            )}
          </div>
        </>
      ) : <p className={muted}>프로젝트 설정의 서비스 설명에 공개 HTTPS 주소를 넣어 주세요.</p>}
      {error && <p role="alert">{error}</p>}
      {page && (
        <>
          <p className={muted}>마지막 확인 · {stamp(page.at)} · {page.watching ? worker ? "매시간 확인" : "자동 확인 대기 중 · 작업 서버를 확인해 주세요." : "수동 확인"}</p>
          {page.failed && <p role="alert">자동 확인에 실패해 마지막으로 읽은 내용을 보여 드립니다.</p>}
          {page.changes.map(({ kind, before, after }) => (
            <article key={kind} className="space-y-2 rounded-lg border border-line p-3">
              <h3 className="font-semibold">{kind} 변경 제안</h3>
              <p className={muted}>이전</p>
              {before.length ? before.map((line) => <p key={line}>{line}</p>) : <p>새로 추가된 내용입니다.</p>}
              <p className={muted}>현재</p>
              {after.length ? after.map(sentence) : <p>페이지에서 문장이 사라졌습니다. 실제 변경 여부를 확인하세요.</p>}
              <Action op="변경 제안 닫기" data={{ kind }} disabled={pending}>제안 닫기</Action>
            </article>
          ))}
          <details className="space-y-2" open={!page.changes.length}>
            <summary className="cursor-pointer">페이지에서 찾은 문장 {page.lines.length}개</summary>
            {page.lines.slice(0, limit).map(sentence)}
            {limit < page.lines.length && (
              <button className={quietButton} type="button" onClick={() => setLimit(limit + 20)}>문장 더 보기</button>
            )}
          </details>
        </>
      )}
    </section>
  );
}
