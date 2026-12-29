"use client";

import { useState } from "react";
import { quietButton } from "@/app/styles";
import { formats, seriesProgress, suggestSeries, type Series } from "@/lib/series";
import { postStatusLabel, stamp, type Post } from "@/lib/studio";
import { Action, Form, field, muted, panel, row, sub, useSpace } from "./shared";

function postLabel(p: Post) {
  const at = p.status === "게시됨" && p.published ? stamp(p.published) : p.date + " " + p.time;
  return [postStatusLabel(p.status), at, p.channel, p.text.slice(0, 56)].join(" · ");
}

function Editor({ plan, close }: { plan: Series; close: () => void }) {
  const { s } = useSpace();
  const [items, setItems] = useState(() => plan.episodes.map((episode, i) => ({ ...episode, key: String(i) })));
  function move(index: number, by: number) {
    const next = [...items];
    next.splice(index + by, 0, ...next.splice(index, 1));
    setItems(next);
  }
  return (
    <Form op="연재 저장" source={plan.id ? JSON.stringify(plan) : undefined} data={{ id: plan.id }}
      button="연재 저장" done={close} secondary={<button type="button" onClick={close}>취소</button>}>
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="min-w-0">연재 주제<input className={field} name="title" required maxLength={60} defaultValue={plan.title} /></label>
        <label>발행 간격(일)<input className={field} name="interval" type="number" min={1} max={365} required defaultValue={plan.interval} /></label>
      </div>
      <p className={muted}>주제와 간격을 고치고 기존 글을 연결하세요. 회차를 옮겨도 게시 날짜와 시간은 바뀌지 않습니다.</p>
      <ol className="space-y-3">
        {items.map(({ key, topic, postId }, index) => (
          <li key={key} className="space-y-2 border-t border-line pt-3">
            <div className={row}>
              <strong className="mr-auto">{index + 1}회</strong>
              <button type="button" className={quietButton} disabled={index === 0} onClick={() => move(index, -1)}>위로</button>
              <button type="button" className={quietButton} disabled={index === items.length - 1} onClick={() => move(index, 1)}>아래로</button>
              <button type="button" className={quietButton} disabled={items.length === 1}
                onClick={() => setItems(items.filter((item) => item.key !== key))}>빼기</button>
            </div>
            <input aria-label={index + 1 + "회 주제"} className={field} required name="topic" maxLength={160} defaultValue={topic} />
            <select aria-label={index + 1 + "회 연결할 글"} name="postId" className={field + " truncate"} defaultValue={postId ?? ""}>
              <option value="">연결할 글 선택 (선택 사항)</option>
              {s.posts.map((p) => <option key={p.id} value={p.id}>{postLabel(p)}</option>)}
            </select>
          </li>
        ))}
      </ol>
      <button type="button" className={quietButton}
        onClick={() => setItems([...items, { topic: "", key: crypto.randomUUID() }])}>회차 추가</button>
    </Form>
  );
}

function NewSeries({ close }: { close: () => void }) {
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState<keyof typeof formats>("개발 일지");
  const [draft, setDraft] = useState<Series>();
  if (draft) return <Editor plan={draft} close={close} />;
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      setDraft({ id: "", title: title.trim(), ...suggestSeries(title, format) });
    }}>
      <label className="block">연재 주제
        <input className={field} value={title} onChange={(event) => setTitle(event.target.value)}
          placeholder="예시) 사진 정리 앱 만들기" maxLength={60} required />
      </label>
      <label className="block">연재 형식
        <select className={field} value={format} onChange={(event) => setFormat(event.target.value as keyof typeof formats)}>
          {Object.keys(formats).map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <div className={row + " justify-end"}>
        <button type="button" onClick={close}>취소</button>
        <button className={quietButton} disabled={!title.trim()}>회차와 간격 제안받기</button>
      </div>
    </form>
  );
}

function Overview({ plan, posts }: { plan: Series; posts: ReadonlyMap<string, Post> }) {
  const { rows, done, next } = seriesProgress(plan, posts);
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  return (
    <section className="space-y-3 border-t border-line pt-3" aria-label={plan.title}>
      <div className={row}>
        <h3 className={sub + " mr-auto"}>{plan.title}</h3>
        <span className={muted}>{plan.interval}일 간격 · {rows.length}회 중 {done}회 게시</span>
      </div>
      {mode === "edit" ? <Editor plan={plan} close={() => setMode("view")} /> : (
        <>
          <ol className="space-y-2">
            {rows.map(({ topic, post }, index) => (
              <li key={index} className={index === next ? "rounded-lg bg-hover p-2" : "px-2"}>
                <p>{index === next && <strong className="text-focus">다음 주제 · </strong>}{index + 1}회 · {topic}</p>
                {post && <p className={muted}>{postLabel(post)}</p>}
              </li>
            ))}
          </ol>
          {mode === "remove" ? (
            <>
              <p>연재 계획만 삭제합니다. 연결한 글과 예약은 그대로 남습니다.</p>
              <div className={row}>
                <Action danger op="연재 삭제" data={{ id: plan.id }}>계획 삭제 확인</Action>
                <button type="button" onClick={() => setMode("view")}>취소</button>
              </div>
            </>
          ) : (
            <div className={row}>
              <button className={quietButton} onClick={() => setMode("edit")}>회차 편집·글 연결</button>
              <button className={quietButton} onClick={() => setMode("remove")}>연재 삭제</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function SeriesPlanner() {
  const { s } = useSpace();
  const [creating, setCreating] = useState(false);
  const posts = new Map(s.posts.map((p) => [p.id, p]));
  return (
    <section className={panel + " min-w-0 wrap-anywhere"} aria-label="연재 기획">
      <div className={row}>
        <h2 className={sub + " mr-auto"}>연재 기획</h2>
        {!creating && <button className={quietButton} onClick={() => setCreating(true)}>새 연재</button>}
      </div>
      {!creating && !s.series?.length && <p className={muted}>주제를 정하면 회차별 내용과 발행 간격을 제안합니다.</p>}
      {creating && <NewSeries close={() => setCreating(false)} />}
      {s.series?.map((plan) => <Overview key={plan.id} plan={plan} posts={posts} />)}
    </section>
  );
}
