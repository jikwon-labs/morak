"use client";

import { useState, useTransition } from "react";
import { checkFacts } from "@/lib/product-facts";
import type { Suggestion } from "@/lib/quality";
import { proofread } from "./quality-actions";
import { firstLine } from "@/lib/calendar-notice";
import { Button, Card, useSpace, muted, row } from "./shared";

const empty = "먼저 본문을 입력해 주세요.";
type Report = { text: string; error: string; suggestions: Suggestion[] };

export function FactCheck({ text }: { text: string }) {
  const { brand, s, version } = useSpace();
  const [report, setReport] = useState<{ text: string; version: number; items: ReturnType<typeof checkFacts> }>();
  const current = report?.text === text && report.version === version ? report : undefined;
  return (
    <div className="space-y-2">
      <Button why={!text.trim() && empty} onClick={() => setReport({ text, version, items: checkFacts(text, brand, s) })}>제품 정보 확인</Button>
      {current && (
        <>
          <p className={muted}>가격, 출시 상태, 기능에 관한 표현을 서비스 설명과 소재함에서 찾습니다. 본문을 고친 뒤 다시 확인하세요.</p>
          <p className={muted}>{s.servicePage
            ? "서비스 페이지는 마지막으로 읽은 내용을 사용합니다." : "서비스 페이지도 비교하려면 소재함에서 먼저 읽어 주세요."}</p>
          {!current.items.length && <p role="status">확인할 제품 정보를 찾지 못했습니다.</p>}
          {current.items.map(({ claim, kind, status, evidence }) => (
            <div className="space-y-1 border-t border-line pt-2" key={kind + claim}>
              <p className={status === "자료와 다름" ? "font-semibold text-warn" : "font-semibold"}>{kind} · {status}</p>
              <p>본문 · {claim}</p>
              {evidence.map(({ source, quote, url }, i) => (
                <p className={muted} key={i}>
                  {url ? <a className="underline" target="_blank" rel="noreferrer" href={url}>{source}</a> : source} · {quote}
                </p>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function Proofreader({ text, onApply }: { text: string; onApply: (text: string) => void }) {
  const { brand, version, ai } = useSpace();
  const [pending, start] = useTransition();
  const [report, set] = useState<Report>();
  const current = report?.text === text ? report : undefined;

  function check() {
    start(async () => {
      const result = await proofread(brand.id, version, text).catch(() => ({
        suggestions: [], error: "검수 결과를 받지 못했습니다. 다시 시도해 주세요.",
      }));
      set({ text, ...result });
    });
  }
  function apply(item: Suggestion) {
    if (!current) return;
    const next = text.replace(item.original, () => item.replacement);
    if (next.length > 6000) return;
    const suggestions = current.suggestions.filter((s) =>
      s !== item && !s.disclosure && next.includes(s.original) && next.indexOf(s.original) === next.lastIndexOf(s.original),
    );
    // 첫 줄의 맞춤법을 먼저 고쳐도 표시 제안은 수정된 첫 줄을 기준으로 남긴다.
    const ad = current.suggestions.find((s) => s.disclosure);
    if (ad && !item.disclosure) {
      const original = next.trimStart().split("\n")[0];
      suggestions.unshift({ ...ad, original, replacement: "[광고] " + original });
    }
    set({ ...current, text: next, suggestions });
    onApply(next);
  }

  return (
    <div className="space-y-2 text-sm wrap-anywhere">
      <FactCheck text={text} />
      <Button why={text.trim() ? pending && "본문을 검수하고 있습니다." : empty} onClick={check}>
        {pending ? "검수 중" : "맞춤법·광고 표시 검수"}
      </Button>
      {!ai && <p className={muted}>제품 정보와 광고 표시는 지금 확인할 수 있습니다. 맞춤법 검사에는 AI 연결이 필요합니다.</p>}
      {current && !pending && (
        <>
          {current.error && <p role="alert">{current.error}</p>}
          {!current.error && !current.suggestions.length && <p role="status">남은 제안이 없습니다.</p>}
          {current.suggestions.map((s) => {
            const tooLong = text.length - s.original.length + s.replacement.length > 6000;
            return (
              <Card as="div" name={"제안 · " + firstLine(s.replacement)} key={s.original + (s.disclosure ? "-ad" : "")} className="space-y-1 border-t border-line pt-2">
                <p>원문 · {s.original}</p>
                <p>제안 · {s.replacement}</p>
                <p className={muted}>이유 · {s.reason}</p>
                <div className={row}>
                  {s.disclosure && (
                    <a className="underline" target="_blank" rel="noreferrer" href="https://www.law.go.kr/LSW/admRulInfoP.do?admRulSeq=2100000280130">
                      공정위 추천·보증 심사지침 Ⅴ.6
                    </a>
                  )}
                  <Button why={tooLong && "적용하면 6000자를 넘습니다."} onClick={() => apply(s)}>
                    {tooLong ? "본문을 먼저 줄여 주세요" : "이 제안 적용"}
                  </Button>
                </div>
              </Card>
            );
          })}
          <p className={muted}>검수는 참고용입니다. 광고 표시가 필요한지는 실제 계약과 게시 내용을 함께 확인해 주세요.</p>
        </>
      )}
    </div>
  );
}
