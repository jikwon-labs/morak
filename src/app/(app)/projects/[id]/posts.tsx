"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarBoard } from "@/app/ui/calendar";
import { ChannelName, ChannelMark } from "@/app/ui/channel";
import { useStableRows } from "@/app/ui/stable-rows";
import { Hint } from "@/app/ui/hint";
import { Segment } from "@/app/ui/segment";
import { WhenFields } from "@/app/ui/when";
import { type Content, type Post, channels, providerOf, issues, kindLabel, postStatusLabel, emptyContent, dateOf, stamp, instant, goals, isChain, chainNotice, joinParts } from "@/lib/studio";
import { postLength, POST_LIMITS } from "@/lib/post-check";
import { deadline, eventLabel, matchesEvent, projectPromotion, promotion, promotionIssue } from "@/lib/promotion";
import { dateLabel } from "@/lib/launch";
import { calendarNotice, firstLine } from "@/lib/calendar-notice";
import { links } from "@/lib/rewrite-check";
import { planOf } from "@/lib/cadence";
import { sameSlot, nextFreeTime } from "@/lib/slot";
import { Action, Button, Card, Copy, Form, Newest, postName, twins, useSpace, field, title, muted, row, working } from "./shared";
import { PostMedia, MediaPreview } from "./media";
import { FactCheck, Proofreader } from "./proofreader";
import { PublishPreview } from "./publish-preview";
import { PartsEditor, PartsView } from "./parts";
import { autosave } from "./actions";

function ongoing(p: Post) {
  return !["초안", "제외", "게시됨"].includes(p.status);
}
export function Editor({ post, close }: { post?: Post; close?: () => void }) {
  const { brand, s, personal, now, accounts, run, pending, worker } = useSpace();
  const [c, set] = useState<Content>(post ?? personal?.draft ?? emptyContent(dateOf(now)));
  const [original] = useState(post);
  const changed = JSON.stringify(original) !== JSON.stringify(post);
  const latest = useRef(c);
  const [uploading, setUploading] = useState(false);
  /** 지금 게시를 확인하는 동안 사용자가 본 계정. 그사이 연결이 바뀌면 확인을 다시 받는다. */
  const [confirmed, confirm] = useState<string>();
  const [saved, say] = useState(personal?.draft && !post ? "임시저장됨" : "");

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const router = useRouter();
  useEffect(() => {
    if (post) return;
    const tick = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(tick);
  }, [post, router]);
  function update(patch: Partial<Content>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    set(next);
    confirm(undefined);
    if (post) return;
    clearTimeout(timer.current);
    say("저장 중");
    timer.current = setTimeout(() => {
      // 먼저 보낸 저장이 늦게 끝났을 때 그 뒤에 고친 내용까지 저장된 것처럼 알리지 않는다.
      const report = (message: string) => latest.current === next && say(message);
      autosave(brand.id, next)
        .then((ok) => report(ok ? "임시저장됨" : "저장 실패"))
        .catch(() => report("저장 실패"));
    }, 400);
  }
  const { channel, text, image, date, time } = c;
  const chain = isChain(c);
  const option = (patch: NonNullable<Content["thread"]>) => update({ thread: { ...c.thread, ...patch } });
  const ready = accounts.find((a) => a.provider === providerOf(channel) && !a.problem);
  const problems = issues(c, s.banned);
  const event = post?.event ?? (post && promotion(post.source, post.date));
  const edited = post && { ...post, ...c, eventReview: post.eventReview &&
    (text === post.text || (!!event && !matchesEvent(text, event))),
    launch: post.launch && { ...post.launch, review: text === post.text ? post.launch.review : undefined } };
  const warning = edited ? promotionIssue(edited, now) : "";
  const immediateWarning = edited ? promotionIssue(edited, now, true) : "";
  const taken = s.posts.filter((p) => p.id !== post?.id && ongoing(p));
  const clash = taken.find((p) => sameSlot(p, c));
  const free = clash && nextFreeTime(c, taken);
  // 버튼마다 지금 누를 수 없는 이유. 비어 있으면 누를 수 있다.
  const busy = changed ? "편집하는 동안 글이 바뀌었습니다." : uploading ? "첨부 파일을 저장하고 있습니다." : pending ? working : "";
  const problem = problems[0]?.message;
  const unsaved = busy || (!text.trim() && "내용을 입력해 주세요.");
  const manual = busy || warning || problem;
  const unbooked = busy || (chain && chainNotice) || warning || problem || (!(date && time) && "게시할 날짜와 시간을 골라 주세요.");
  const unready = busy || (chain && chainNotice) || (!ready && channel + " 계정을 연결해 주세요.") || (!worker && "자동 게시를 사용하려면 서버 설정이 필요합니다.")
    || immediateWarning || problem || (s.paused && "전체 예약 게시가 일시정지됐습니다.");
  const fixed = uploading ? "첨부 파일을 저장하고 있습니다." : c.images?.some((item) => item.generated) ? "AI로 만든 이미지가 있어 표시를 끌 수 없습니다." : "";
  const confirming = !!ready && confirmed === ready.remote;
  const submit = (op: string) => {
    if (changed || uploading) return;
    clearTimeout(timer.current);
    run(op, { id: post?.id ?? "", content: JSON.stringify(c), allow: clash ? "1" : "0", account: confirmed ?? "" }, close);
  };
  return (
    <>
      {!post && (
        <div className={row}>
          <h1 className={title}>새 콘텐츠 작성</h1>
          <span role="status" className={muted}>{saved}</span>
        </div>
      )}
      <Card as="section" name={post ? postName(post) + twins(s.posts, postName)(post) + " 수정" : "새 콘텐츠"}>
        {c.parts ? <ChannelName channel={channel} /> : <Segment
          label="게시할 채널"
          options={channels}
          value={channel}
          onChange={(channel) => update({ channel })}
          mark={(channel) => <ChannelMark channel={channel} />}
        />}
        {c.parts && <PartsEditor channel={channel} parts={c.parts} link={post?.link}
          onChange={(parts) => update({ parts, ...(chain && { text: joinParts(parts) }) })} />}
        {!chain && <div className="rounded-lg border border-line-strong bg-page focus-within:border-focus">
          <textarea
            aria-label="콘텐츠 내용"
            placeholder="게시할 내용을 입력해 주세요."
            maxLength={6000}
            rows={6}
            value={text}
            onChange={(e) => update({ text: e.target.value })}
            className="block max-h-80 w-full resize-y p-3 text-base text-ink outline-none"
          />
          <p className="px-3 pb-2 text-right text-muted tabular-nums">
            {postLength(channel, text)} / {POST_LIMITS[channel].length}
          </p>
        </div>}
        {chain ? <FactCheck text={text} /> : <Proofreader text={text} onApply={(text) => update({ text })} />}
        <PostMedia content={c} update={update} uploading={uploading} onBusy={setUploading} />
        <PublishPreview content={c} handle={ready?.handle} />
        {(image || uploading) && (
          <>
            <Hint text={fixed} />
            <label className={row}>
              <input type="checkbox" disabled={!!fixed} title={fixed || undefined} checked={c.ai}
                onChange={(e) => update({ ai: e.target.checked, images: c.images?.map((item) => ({ ...item, marked: undefined })) })} />
              AI로 생성한 이미지
            </label>
          </>
        )}
        {channel === "스레드" && (
          <details className="space-y-3">
            <summary className="disclosure text-muted">스레드 게시 옵션</summary>
            <input
              className={field}
              maxLength={50}
              aria-label="주제 태그"
              placeholder="주제 태그"
              value={c.thread?.topic ?? ""}
              onChange={(e) => option({ topic: e.target.value })}
            />
            <select
              className={field}
              aria-label="답글 대상"
              value={c.thread?.reply ?? "everyone"}
              onChange={(e) => option({ reply: e.target.value as NonNullable<Content["thread"]>["reply"] })}
            >
              <option value="everyone">모두 답글 가능</option>
              <option value="accounts_you_follow">팔로우하는 계정만</option>
              <option value="mentioned_only">언급한 계정만</option>
            </select>
            <textarea
              className={field}
              maxLength={400}
              aria-label="투표 선택지, 한 줄에 하나씩 2~4개"
              placeholder="투표 선택지 (한 줄에 하나씩 2~4개)"
              value={c.thread?.poll ?? ""}
              onChange={(e) => option({ poll: e.target.value })}
            />
            <label className={row}>
              <input type="checkbox" checked={!!c.thread?.approveReplies} onChange={(e) => option({ approveReplies: e.target.checked })} />
              답글을 승인한 뒤 공개
            </label>
            {c.thread?.approveReplies && !ready?.scopes.includes("threads_manage_replies") && (
              <p className={muted}>모락에서 승인하려면 웹훅을 설정하고 스레드 계정을 다시 연결해 주세요.</p>
            )}
            <label className={row}>
              <input type="checkbox" checked={!!c.thread?.ghost} onChange={(e) => option({ ghost: e.target.checked })} />
              24시간 후 사라지는 고스트 글
            </label>
            <label className={row}>
              <input type="checkbox" checked={!!c.thread?.spoiler} onChange={(e) => option({ spoiler: e.target.checked })} />
              이미지를 스포일러로 가리기
            </label>
            {ready?.scopes.includes("threads_share_to_instagram") && (
              <label className={row}>
                <input type="checkbox" checked={!!c.thread?.story} onChange={(e) => option({ story: e.target.checked })} />
                인스타그램 스토리에도 공유
              </label>
            )}
          </details>
        )}
        <details>
          <summary className="disclosure text-muted">유형 · 추적 링크</summary>
          <input
            aria-label="유형"
            className={field + " my-2"}
            value={kindLabel(c.kind)}
            onChange={(e) => update({ kind: e.target.value })}
          />
          {s.posts.some((p) => p.id !== post?.id && p.text === text) && <p>같은 내용의 글이 있습니다.</p>}
          <Link href="?view=links" className="underline">
            추적 링크 관리
          </Link>
        </details>
        {chain && <p className={muted}>{chainNotice}</p>}
        {text &&
          problems.map((i) => (
            <div key={i.message} className={row + " text-warn"}>
              {i.message}
              {i.fix && (
                <Button onClick={() => update({ text: i.fix!.text })}>{i.fix.label}</Button>
              )}
            </div>
          ))}
        <div className={row + " border-t border-line pt-3"}>
          <WhenFields date={date} time={time} min={dateOf(now)} onChange={update} />
          <span className={muted}>한국 시간</span>
        </div>
        {post?.launch && (
          <div className="space-y-1 rounded-lg border border-line p-3 text-sm">
            <p>{post.launch.step} · 출시일 {post.launch.date}</p>
            {warning && <p role="alert" className="text-warn">{warning}</p>}
          </div>
        )}
        {!post?.launch && (event || post?.eventReview) && (
          <div className="space-y-1 rounded-lg border border-line p-3 text-sm">
            {event?.date && <p>행사 안내는 {eventLabel(event)} 게시할 수 있습니다.</p>}
            {warning && <p role="alert" className="text-warn">{warning}</p>}
            <p className={muted}>
              이 글만 수정하면 다른 글에는 반영되지 않습니다.{" "}
              <Link href={post?.noteId ? "?view=materials" : "?view=settings#description"} className="text-focus underline">
                {post?.noteId ? "소재함에서 일정 변경" : "서비스 설명에서 일정 변경"}
              </Link>
            </p>
            {post?.eventReview && <p className="whitespace-pre-line">변경된 원문 · {post.source}</p>}
            {!!image && <p className={muted}>이미지에 적힌 일정도 확인해 주세요.</p>}
          </div>
        )}
        {clash && (
          <div role="status" className={row + " text-warn"}>
            같은 시간에 {channel} 예약이 있습니다.{" "}
            {free && (
              <Button onClick={() => update({ time: free })}>{free}로 변경</Button>
            )}
          </div>
        )}
        {chain ? null : !ready ? (
          <p className={muted}>
            계정을 연결하기 전에도 예약할 수 있습니다.{" "}
            <Link className="underline" href={"?view=" + providerOf(channel)}>
              연결
            </Link>{" "}
            한 뒤 다시 승인하면 게시됩니다.
          </p>
        ) : !worker ? (
          <p className="text-warn">자동 게시를 사용하려면 서버 설정이 필요합니다.</p>
        ) : (
          <p>게시 계정 · @{ready.handle}</p>
        )}
        {changed && (
          <p role="alert" className="text-warn">
            편집하는 동안 글이 바뀌었습니다. 입력한 내용을 복사해 둔 뒤 편집창을 닫고 다시 열어 주세요.
          </p>
        )}
        <div className={row + " justify-end"}>
          {close && <Button onClick={close}>닫기</Button>}
          <Button why={unsaved} onClick={() => submit("초안 저장")}>초안 저장</Button>
          <Button why={manual} onClick={() => submit("직접 하기")}>직접 게시</Button>
          <Button why={unready} aria-expanded={confirming} onClick={() => confirm(ready?.remote)}>지금 게시</Button>
          <Button primary why={unbooked} onClick={() => submit("예약")}>
            {clash ? "그대로 예약하기" : post ? "승인하고 예약" : "예약하기"}
          </Button>
        </div>
        {confirming && (
          <div role="group" aria-label="지금 게시 확인" className={row + " justify-end border-t border-line pt-3"}>
            <p className="text-ink">{channel} @{ready.handle}에 바로 올립니다.</p>
            <div className="flex gap-2">
              <Button autoFocus onClick={() => confirm(undefined)}>취소</Button>
              <Button primary why={unready} onClick={() => submit("지금 게시")}>올리기</Button>
            </div>
          </div>
        )}
      </Card>
      {!post && (
        <details>
          <summary className="disclosure text-muted">예약된 콘텐츠 보기</summary>
          <Calendar readonly />
        </details>
      )}
    </>
  );
}
const replyDays = 3;
/** 본문에 주소가 없는 스레드 글에만 권한다. 주소는 AI가 아니라 등록된 값에서 가져온다. */
function FirstReply({ p }: { p: Post }) {
  const { brand, now } = useSpace();
  if (p.channel !== "스레드" || !brand.link_url || p.event || p.source === "직접 작성" || p.status === "제외" || links(p.text).length) return null;
  if (p.published && now - Date.parse(p.published) > replyDays * 86400000) return null;
  const text = brand.name + "\n" + brand.link_url;
  return (
    <div className="space-y-2 border-l-2 border-line-strong pl-3 text-sm">
      <p className="font-semibold text-ink">첫 답글</p>
      <p className="whitespace-pre-wrap break-all">{text}</p>
      <div className={row}>
        <Copy text={text}>첫 답글 복사</Copy>
        <span className={muted}>자동으로 올라가지 않습니다. 글을 올린 뒤 답글로 붙여 넣어 주세요.</span>
      </div>
    </div>
  );
}
function Preview({ p, stable = false }: { p: Post; stable?: boolean }) {
  return (
    <>
      <div className={row}>
        <ChannelName channel={p.channel} />
        <span className={muted}>
          {kindLabel(p.kind)} · {p.date} {p.time}
        </span>
      </div>
      {!isChain(p) && <p {...(stable && { tabIndex: 0, role: "group", "aria-label": "본문" })} className={`whitespace-pre-wrap text-base leading-relaxed text-ink ${stable && !p.parts ? "max-h-[8lh] overflow-y-auto" : ""}`}>{p.text}</p>}
      {p.parts && <PartsView channel={p.channel} parts={p.parts} link={p.link} />}
      <FirstReply p={p} />
      {p.channel === "스레드" && p.thread && (
        <p className={muted}>
          {[
            p.thread.topic,
            p.thread.poll?.split("\n").join(" / "),
            p.thread.ghost && "고스트",
            p.thread.approveReplies && "답글 승인",
            p.thread.story && "스토리 공유",
            p.thread.spoiler && "스포일러",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <MediaPreview content={p} />
    </>
  );
}
function LaunchInfo({ p }: { p: Post }) {
  const { now } = useSpace();
  const { date, step, review } = p.launch!;
  return (
    <div className="space-y-2 rounded-lg border border-line p-3 text-sm">
      <p>{step} · 출시일 {date}</p>
      {review && (
        <>
          <p>출시일이 {review}에서 {date}로 바뀌어 게시일도 옮겼습니다.
            {p.text.includes(dateLabel(review)) && " 본문에 이전 출시일(" + dateLabel(review) + ")이 남아 있습니다."}
          </p>
          <Action op="출시 글 확인" data={{ id: p.id }}>본문 확인 완료</Action>
        </>
      )}
      <details>
        <summary className="disclosure text-muted">출시일 변경</summary>
        <Form key={date} op="출시일 변경" data={{ id: p.id }} button="출시일 바꾸기">
          <p className={muted}>함께 만든 글의 게시일을 같은 간격으로 옮깁니다. 예약한 글은 초안으로 돌아갑니다.</p>
          <input type="date" name="date" aria-label="새 출시일" className={field} required min={dateOf(now)} defaultValue={date} />
        </Form>
      </details>
    </div>
  );
}
function DraftCard({ p, edit }: { p: Post; edit: () => void }) {
  const [mode, set] = useState("");
  const [tone, setTone] = useState(p.tone ?? "");
  const close = () => set("");
  const data = { id: p.id };
  const { s, now, accounts, previews, feedback, brand, ai } = useSpace();
  const preview = previews.find((v) => v.post === p.id);
  const conflict = s.posts.some((q) => ongoing(q) && sameSlot(q, p));
  const check = promotionIssue(p, now) || issues(p, s.banned)[0]?.message || (instant(p) <= now ? "게시 시간을 다시 선택해 주세요." : "");
  return (
    <Card name={postName(p) + twins(s.posts, postName)(p)}>
      <Preview p={p} stable={p.status === "초안"} />
      {p.status === "제외" ? (
        <>
          <p className="text-warn">제외 사유 · {p.reason}</p>
          <div className={row}>
            <Action op="되살리기" data={data} />
            <Action op="다시 쓰기" data={data}>
              제외 이유를 반영해 다시 쓰기
            </Action>
          </div>
        </>
      ) : (
        <>
          <details className={muted}>
            <summary className="disclosure">만든 이유와 사용한 재료</summary>
            <p className="my-2">{p.why}</p>
            <p>{p.source}</p>
          </details>
          {brand.owner && (
            <details className={muted}>
              <summary className="disclosure">미리보기 공유 · {preview ? "공유 중" : "비공개"}</summary>
              <div className={row + " mt-2"}>
                {preview ? (
                  <>
                    <a target="_blank" rel="noreferrer" href={"/review/" + preview.id}>
                      공유한 본문 보기
                    </a>
                    <Copy path={"/review/" + preview.id} />
                    <Action op="공유 중지" data={data} />
                  </>
                ) : (
                  <>
                    <Form op="미리보기 공유" data={data} button="공개 링크 만들기">
                      <p>지금 본문을 7일간 공유합니다. 링크가 있는 사람은 누구나 읽고 의견을 남길 수 있습니다.</p>
                      {(p.image || p.video) && (
                        <label className={row}>
                          <input type="checkbox" name="attachments" />
                          {p.video ? "동영상도 공유" : "이미지와 대체 텍스트도 공유"}
                        </label>
                      )}
                    </Form>
                  </>
                )}
              </div>
            </details>
          )}
          {feedback
            .filter((f) => f.post === p.id)
            .map((f, i) => (
              <p key={i} className="border-l-2 border-accent pl-2">
                공유본 {f.sentence + 1}번째 문장 · {f.body}
              </p>
            ))}
          {p.launch && <LaunchInfo p={p} />}
          {p.tone && <p>요청한 느낌 · {p.tone}</p>}
          {check && <p className="text-warn">{check}</p>}
          {p.event && p.image && <p className={muted}>이미지에 적힌 일정은 자동으로 바뀌지 않습니다. 게시 전에 확인해 주세요.</p>}
          {isChain(p) ? <p className={muted}>{chainNotice}</p> : !accounts.some((a) => a.provider === providerOf(p.channel) && !a.problem) && (
            <p className={muted}>계정을 연결한 뒤 다시 승인하면 게시됩니다.</p>
          )}
          {conflict && <p className="text-warn">같은 시간에 이미 예약된 콘텐츠가 있습니다.</p>}
          {mode === "remake" ? (
            <Form op="다시 만들기" data={data} button="새 초안 만들기" before={close}>
              <input
                className={field}
                name="reason"
                aria-label="원하는 느낌 (선택)"
                placeholder="원하는 느낌 (선택)"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
              />
              <div className={row}>
                {["더 짧게", "더 친근하게", "더 구체적으로"].map((t) => (
                  <Button key={t} aria-pressed={tone === t} onClick={() => setTone(t)}>{t}</Button>
                ))}
                <button type="button" onClick={close}>취소</button>
              </div>
            </Form>
          ) : mode === "goal" ? (
            <div className="space-y-3">
              <p className={muted}>
                {ai ? "이 초안은 그대로 두고, 첫 문장과 행동 유도 문구를 바꾼 새 초안을 만듭니다."
                  : "프로젝트 설정에서 AI를 연결하면 사용할 수 있습니다."}
              </p>
              <div className={row}>
                {goals.map((goal) => (
                  <Action key={goal} op="목적별 다시 쓰기" data={{ ...data, reason: goal }} why={!ai && "프로젝트 설정에서 AI를 연결해 주세요."} done={close}>
                    {goal}
                  </Action>
                ))}
                <button type="button" onClick={close}>취소</button>
              </div>
            </div>
          ) : mode === "exclude" ? (
            <Form op="제외" data={data} button="제외하기">
              <input className={field} name="reason" aria-label="제외 사유" placeholder="제외 사유" required maxLength={500} />
              <button type="button" onClick={close}>취소</button>
            </Form>
          ) : (
            <div className={row + " justify-end"}>
              <span className={p.history.length ? "" : "invisible"} aria-hidden={!p.history.length}>
                <Action op="되돌리기" data={data} why={!p.history.length && "되돌릴 내용이 없습니다."} />
              </span>
              {!p.parts && <Button onClick={() => set("remake")}>다시 만들기</Button>}
              {!p.parts && !p.event && !p.eventReview && !p.launch?.review && (
                <Button onClick={() => set("goal")}>목적별 다시 쓰기</Button>
              )}
              <Button onClick={() => set("exclude")}>제외</Button>
              <Button onClick={edit}>직접 수정</Button>
              <Action
                op={isChain(p) ? "직접 하기" : "예약"}
                why={check}
                data={{
                  ...data,
                  content: JSON.stringify({ ...p, history: [], source: "", why: "" }),
                  allow: conflict ? "1" : "0",
                }}
                primary
              >
                {isChain(p) ? "직접 게시" : conflict ? "그대로 예약하기" : "승인하고 예약"}
              </Action>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
export function Drafts({ excluded = false }: { excluded?: boolean }) {
  const { s, ai, view, now, brand, excluding } = useSpace();
  const event = projectPromotion(brand, s, dateOf(now));
  const expired = event?.date && Date.parse(deadline(event) + ":00+09:00") <= now;
  const [editing, setEditing] = useState<string[]>([]);
  const status = excluded ? "제외" : "초안";
  const visible = s.posts
    .filter((p) => editing.includes(p.id) || p.status === status)
    .sort((a, b) => instant(a) - instant(b));
  const rows = visible.filter((p) => p.status === status);
  const displayed = visible.filter((p) => excluded || p.id !== excluding);
  const week = rows.filter((p) => instant(p) > now && instant(p) < now + 7 * 86400000 && !promotionIssue(p, now) && !issues(p, s.banned).length && !isChain(p));
  const total = planOf(s.cadence).total;
  const asks = !!total && !event;
  const H = view === "home" ? "h2" : "h1";
  return (
    <>
      <div className={row + " justify-between"}>
        <H className={title}>
          {excluded ? "제외한 콘텐츠" : "초안 검토"} {rows.length}개
        </H>
        {!excluded && !asks && (
          <Action primary op="일주일 초안" why={expired ? "모집 기간이 지났습니다." : event && !event.date ? "행사 날짜를 하나만 적어 주세요."
            : !total && "게시 주기에서 일주일에 올릴 개수를 정해 주세요."}>
            일주일 치 만들기
          </Action>
        )}
      </div>
      {!excluded && asks && (
        <Form op="일주일 초안" button="일주일 치 만들기" reset>
          <label className="block space-y-1">
            <span className="text-ink">이번 주에 처음 생긴 일이나 바꾼 것이 있나요? (선택)</span>
            <textarea className={field} name="text" rows={2} maxLength={500} placeholder="예: 모르는 분이 처음으로 문의를 남겼어요" />
          </label>
          <p className={muted}>적은 일로 먼저 쓰고 소재함에도 저장합니다. 숫자는 직접 확인한 것만 적어 주세요.</p>
        </Form>
      )}
      {!excluded && (
        <>
          <p className={muted}>
            매주 {s.cadence.draftDay}요일 · 주간 목표 {total}개 ·{" "}
            <Link href="?view=settings#cadence" className="underline">
              게시 주기 변경
            </Link>
            {!event && !ai && " · 입력한 내용으로 만든 초안"}
          </p>
          {event ? (
            <div className="space-y-1 rounded-lg border border-line p-3 text-sm">
              <p className="font-semibold text-ink">{!event.date ? "행사 날짜를 하나만 적어 주세요."
                : expired ? "모집 기간이 지났습니다." : "모집 글 게시 · " + eventLabel(event) + " (한국 시간)"}</p>
              <p>{!event.date || expired
                ? "서비스 설명에 행사 날짜와 시작 시간을 적어 주세요. 날짜가 여러 개라면 소재함에 행사별로 나눠 적어 주세요."
                : "행사 전 일정에 맞춰 초안을 만듭니다. 참여 조건은 원문에서 가져오고, 글마다 승인 후 게시합니다."}</p>
              {brand.owner ? <Link className="text-focus underline" href="?view=settings#description">행사 정보 수정</Link>
                : <p className={muted}>일정 변경은 프로젝트 소유자에게 요청해 주세요.</p>}
            </div>
          ) : !ai && <p className={muted}>AI 연결 전에는 짧은 소개를 한 글로 묶습니다. 여러 글이 필요하면 소재를 추가해 주세요.</p>}
          {!event && !asks && !s.notes.length && (
            <p className="rounded-lg border border-line px-3 py-3">
              겪은 일이나 사용자 반응을{" "}
              <Link href="?view=materials" className="text-focus underline">
                소재함에 추가
              </Link>
              하면 초안에 반영합니다.
            </p>
          )}
          {rows.length > 1 && (
            <div className={row}>
              {rows.some((p) => !p.parts) && <Action op="모두 다시 만들기">남은 초안 다시 만들기</Action>}
              {week.length > 1 && (
                <Form op="묶음 승인" button={"앞으로 7일 치 초안 " + week.length + "개 승인"}>
                  {week.map((p) => (
                    <input key={p.id} type="hidden" name="posts" value={p.id} />
                  ))}
                </Form>
              )}
            </div>
          )}
        </>
      )}
      {!displayed.length && (
        <p className="border-t border-line py-5 text-muted">
          {excluded ? "제외한 콘텐츠가 없습니다." : "검토할 초안이 없습니다. 직접 작성하거나 일주일 치를 만들어 보세요."}
        </p>
      )}
      {displayed.map((p) =>
        editing.includes(p.id) ? (
          <Editor key={p.id} post={p} close={() => setEditing((ids) => ids.filter((id) => id !== p.id))} />
        ) : (
          <DraftCard key={p.id} p={p} edit={() => setEditing((ids) => [...ids, p.id])} />
        ),
      )}
    </>
  );
}
export function Calendar({ readonly = false }: { readonly?: boolean }) {
  const { s, now, brand, worker } = useSpace();
  const today = dateOf(now);
  const [month, set] = useState(today.slice(0, 7));
  const [selection, setSelection] = useState<Post>();
  const id = selection?.id ?? "";
  const select = (key: string) => setSelection(s.posts.find((q) => q.id === key));
  const editing = !readonly && selection && ["예약", "실패"].includes(selection.status);
  const [double, toggle] = useState(false);
  const posts = s.posts.filter((p) => p.status !== "제외" && p.status !== "초안").sort((a, b) => instant(a) - instant(b));
  const p = s.posts.find((q) => q.id === id);
  const twin = twins(s.posts, postName);
  const next = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 1)).toISOString().slice(0, 7);
  return (
    <div className="space-y-4 pt-3">
      {!readonly && (
        <div className={row + " justify-between"}>
          <h1 className={title}>예약된 콘텐츠 {posts.filter(ongoing).length}개</h1>
          {brand.owner && <Action op="일시정지">{s.paused ? "예약 재개" : "전체 예약 정지"}</Action>}
        </div>
      )}
      {posts
        .filter((q) => ongoing(q) && (q.status !== "예약" || !q.account || instant(q) < now))
        .map((q) => {
          const notice = calendarNotice(q, s, now, worker);
          return (
            <button type="button" key={q.id} aria-current={q.id === id || undefined} onClick={() => select(q.id)} className="block text-left">
              <span className={"block " + (notice.warn ? "text-warn" : "text-ink")}>{notice.message}</span>
              <span className={"block " + muted}>
                {q.channel} · {q.date} {q.time} · {firstLine(q.text)}
                <span className="sr-only">{twin(q)}</span>
              </span>
            </button>
          );
        })}
      {p && (
        <Card as="section" name={editing ? "선택한 콘텐츠" : postName(p) + twin(p)}>
          <div className={row + " justify-between"}>
            <strong>
              {postStatusLabel(p.status)} · {p.error}
            </strong>
            <Button onClick={() => select("")}>닫기</Button>
          </div>
          {!editing ? <Preview p={p} /> : <Editor key={id} post={p} close={() => select("")} />}
          {!readonly && (
            <div className={row}>
              {["직접 하기", "확인 불가"].includes(p.status) && (
                <>
                  <Action op="게시 확인" data={{ id }}>
                    게시된 글 확인 완료
                  </Action>
                  <Action op="미게시 확인" data={{ id }} done={() => select("")}>
                    게시하지 않음 · 초안으로 돌리기
                  </Action>
                </>
              )}
              {["예약", "실패"].includes(p.status) && <Action op="예약 취소" data={{ id }} done={() => select("")} />}
            </div>
          )}
        </Card>
      )}
      <label className={row}>
        <input type="checkbox" checked={double} onChange={(e) => toggle(e.target.checked)} />
        다음 달 함께 보기
      </label>
      {[month, ...(double ? [next] : [])].map((m) => (
        <section key={m} aria-label={+m.slice(0, 4) + "년 " + +m.slice(5) + "월 예약"}>
          <CalendarBoard posts={posts.map((post) => ({ ...post, status: postStatusLabel(post.status) }))} today={today} selectedId={id} month={m} onMonth={set} onOpen={select} />
        </section>
      ))}
    </div>
  );
}
export function Past() {
  const { s, name, members } = useSpace();
  const [person, set] = useState("");
  const posts = s.posts
    .filter((p) => p.published && (!person || p.author === person))
    .sort((a, b) => b.published!.localeCompare(a.published!));
  const ordered = useStableRows(posts, person);
  const twin = twins(ordered.rows, postName);
  return (
    <>
      <h1 className={title}>지난 게시물</h1>
      <div className="flex items-center gap-2">
        <select className={field} aria-label="올린 사람" value={person} onChange={(e) => set(e.target.value)}>
          <option value="">모든 팀원</option>
          {members.map((m) => (
            <option value={m.person} key={m.person}>
              {m.label}
            </option>
          ))}
        </select>
        <Newest list={ordered} />
      </div>
      {!posts.length && <p>게시된 콘텐츠가 없습니다.</p>}
      {ordered.rows.map((p) => (
        <Card name={postName(p) + twin(p)} key={p.id}>
          <Preview p={p} />
          <p>
            {stamp(p.published!)} · {name(p.author)}
          </p>
          <details>
            <summary className="disclosure">
              성과 기록 {p.latest && " · 조회 " + p.latest.views + " · 답글 " + p.latest.replies}
            </summary>
            <Form op="수치 기록" data={{ id: p.id }}>
              <label>
                조회수
                <input type="number" name="views" min={0} required defaultValue={p.latest?.views} className={field} />
              </label>
              <label>
                답글·댓글
                <input type="number" name="replies" min={0} required defaultValue={p.latest?.replies} className={field} />
              </label>
            </Form>
          </details>
          <Action op="다시 쓰기" data={{ id: p.id }}>
            다른 내용으로 다시 쓰기
          </Action>
        </Card>
      ))}
    </>
  );
}
