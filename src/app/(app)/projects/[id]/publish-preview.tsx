"use client";
import Image from "next/image";
import { useState } from "react";
import { quietButton } from "@/app/styles";
import { ChannelName } from "@/app/ui/channel";
import type { Content } from "@/lib/studio";
import { attachments, MediaPreview } from "./media";
import { muted, row } from "./shared";

function Pictures({ content }: { content: Content }) {
  const images = attachments(content);
  const [selected, select] = useState(0);
  if (content.video) return <MediaPreview content={content} />;
  if (!images.length) return null;
  // 편집 중 이미지를 지우면 마지막 장으로 옮긴다.
  const index = Math.min(selected, images.length - 1);
  return (
    <div className="space-y-2">
      <Image
        src={images[index].image} alt={images[index].alt || "첨부 이미지"} unoptimized width={400} height={400}
        className={"h-72 w-full rounded-lg bg-hover object-contain" + (content.channel === "스레드" && content.thread?.spoiler ? " blur-xl" : "")}
      />
      {images.length > 1 && (
        <div className={row + " justify-center"}>
          <button type="button" className={quietButton + " disabled:opacity-50"} disabled={!index} onClick={() => select(index - 1)}>이전 이미지</button>
          <span className={muted + " tabular-nums"}>{index + 1} / {images.length}</span>
          <button type="button" className={quietButton + " disabled:opacity-50"} disabled={index === images.length - 1} onClick={() => select(index + 1)}>다음 이미지</button>
        </div>
      )}
    </div>
  );
}

/** 저장하지 않은 편집 내용을 채널별 배치로 보여 준다. 실제 앱 화면을 그대로 옮긴 것은 아니다. */
export function PublishPreview({ content, handle }: { content: Content; handle?: string }) {
  const { channel, text, thread } = content;
  const threads = channel === "스레드";
  const poll = threads ? thread?.poll?.trim().split("\n").map((choice) => choice.trim()).filter(Boolean) : undefined;
  const account = <strong className="text-ink">{handle ? "@" + handle : "연결할 계정"}</strong>;
  const body = text.trim() ? <p className="whitespace-pre-wrap break-words text-base text-ink">{text}</p>
    : <p className={muted}>본문을 입력하면 여기에 보입니다.</p>;
  return (
    <details>
      <summary className="cursor-pointer text-muted">게시 미리보기</summary>
      <section aria-label={channel + " 게시 미리보기"} className="mt-2 max-w-md space-y-3 overflow-hidden rounded-lg border border-line bg-page p-3">
        <ChannelName channel={channel} />
        {threads ? (
          <>
            <p className={row}>{account}{thread?.topic && <span className={muted}>{thread.topic}</span>}</p>
            {content.parts ? content.parts.map((p, i) => (
              <p key={i} className="whitespace-pre-wrap break-words border-l-2 border-line-strong pl-3 text-base text-ink">{p.text}</p>
            )) : body}
            <Pictures content={content} />
            {!!poll?.length && (
              <ul className="space-y-1">
                {poll.map((choice, i) => <li key={i} className="rounded-lg border border-line-strong px-3 py-2">{choice}</li>)}
              </ul>
            )}
          </>
        ) : (
          <>
            <p>{account}</p>
            {content.image || content.video ? <Pictures content={content} />
              : <p className="rounded-lg bg-hover p-6 text-center text-muted">이미지나 동영상을 추가해 주세요.</p>}
            {body}
          </>
        )}
        <p className={muted}>예상 화면입니다. 글이 접히는 위치와 이미지가 잘리는 범위는 앱과 기기에 따라 다릅니다.</p>
      </section>
    </details>
  );
}
