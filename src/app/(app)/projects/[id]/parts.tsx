"use client";
import { useState } from "react";
import { quietButton } from "@/app/styles";
import { POST_LIMITS, postLength, type Channel } from "@/lib/post-check";
import { channels, type Part } from "@/lib/studio";
import { Action, field, muted, row, useSpace } from "./shared";

const label = (channel: Channel, i: number) => i + 1 + (channel === "스레드" ? "번째 글" : "번째 카드");

function Quote({ quote, link }: { quote: string; link?: string }) {
  if (!quote) return null;
  return (
    <details className={muted}>
      <summary className="cursor-pointer">인용한 원문</summary>
      <blockquote className="mt-1 whitespace-pre-wrap break-words border-l-2 border-line-strong pl-2">{quote}</blockquote>
      {link && <a className="underline" href={link} target="_blank" rel="noreferrer">원문 열기</a>}
    </details>
  );
}

function CopyText({ text }: { text: string }) {
  const [copied, set] = useState("");
  return (
    <button type="button" className={quietButton} onClick={async () => {
      try {
        await navigator.clipboard.writeText(text);
        set(text);
      } catch {
        window.prompt("본문 복사", text);
      }
    }}>
      {copied === text ? "복사됨" : "본문 복사"}
    </button>
  );
}

export function PartsView({ channel, parts, link }: { channel: Channel; parts: Part[]; link?: string }) {
  return (
    <section aria-label={channel === "스레드" ? "연속 글" : "카드 문안"} className="space-y-3">
      {link && <p className={muted + " break-all"}>원문 · <a className="underline" href={link} target="_blank" rel="noreferrer">{link}</a></p>}
      <ol className="space-y-3">
        {parts.map((p, i) => (
          <li key={i} className="space-y-2 rounded-lg border border-line p-3">
            <div className={row + " justify-between"}><strong>{label(channel, i)}</strong><CopyText text={p.text} /></div>
            <p className="whitespace-pre-wrap break-words text-base text-ink">{p.text}</p>
            <Quote quote={p.quote} link={link} />
          </li>
        ))}
      </ol>
      {channel === "인스타그램" && <p className={muted}>카드 문안은 이미지에 자동으로 들어가지 않습니다. 문안을 넣은 이미지를 순서대로 첨부해 주세요.</p>}
    </section>
  );
}

export function PartsEditor({ channel, parts, link, onChange }: {
  channel: Channel; parts: Part[]; link?: string; onChange: (parts: Part[]) => void;
}) {
  const move = (from: number, to: number) => {
    const next = [...parts];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  return (
    <ol className="space-y-3">
      {parts.map((p, i) => (
        <li key={i} className="space-y-2 rounded-lg border border-line p-3">
          <div className={row}>
            <strong className="mr-auto">{label(channel, i)}</strong>
            <button type="button" className={quietButton + " disabled:opacity-50"} disabled={!i} aria-label={label(channel, i) + " 위로"} onClick={() => move(i, i - 1)}>위로</button>
            <button type="button" className={quietButton + " disabled:opacity-50"} disabled={i === parts.length - 1} aria-label={label(channel, i) + " 아래로"} onClick={() => move(i, i + 1)}>아래로</button>
            <button type="button" className={quietButton + " disabled:opacity-50"} disabled={parts.length === 1} aria-label={label(channel, i) + " 빼기"} onClick={() => onChange(parts.filter((_, j) => j !== i))}>빼기</button>
          </div>
          <textarea aria-label={label(channel, i) + " 문안"} rows={4} maxLength={2200} className={field} value={p.text}
            onChange={(e) => onChange(parts.map((old, j) => (j === i ? { ...old, text: e.target.value } : old)))} />
          {channel === "스레드" && <p className="text-right text-muted tabular-nums">{postLength(channel, p.text)} / {POST_LIMITS[channel].length}</p>}
          <Quote quote={p.quote} link={link} />
        </li>
      ))}
    </ol>
  );
}

/** 짧은 소재에는 나눌 내용이 없어 버튼을 숨긴다. */
export function Repurpose({ id }: { id: string }) {
  const { s, ai } = useSpace();
  const text = s.notes.find((n) => n.id === id)?.text ?? "";
  if (text.length < 200) return null;
  return (
    <details>
      <summary className="cursor-pointer text-muted">긴 글 나누기</summary>
      <div className="mt-2 space-y-3">
        <p className={muted}>{ai ? "핵심 내용을 골라 나누고, 근거가 된 원문을 함께 보여 줍니다."
          : "AI 연결 전에는 문단의 앞 문장을 그대로 옮깁니다."}</p>
        <div className={row}>
          {channels.map((channel) => (
            <Action key={channel} op="긴 글 나누기" data={{ id, channel }}>
              {channel === "스레드" ? "스레드 연속 글 만들기" : "카드뉴스 문안 만들기"}
            </Action>
          ))}
        </div>
      </div>
    </details>
  );
}
