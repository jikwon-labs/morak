import {
  type Brand,
  type Studio,
  type Post,
  type Note,
  type Goal,
  breakdown,
  kindLabel,
  channels,
  notify,
  slots,
  addDays,
  dateOf,
  day,
  instant,
  sentences,
} from "./studio";
import { beforeEvent, eventCopy, eventLabel, noteAnchor, projectPromotion, promotion } from "./promotion";
import { nextFreeTime, sameSlot, type Slot } from "./slot";
import { launchAim, launchCopy, launchDatesMatch, launchPlan } from "./launch";

import type { AiRequest } from "./quota";
import { generateText } from "./ai-text";
import { joinShortLines, voice } from "./voice";
export { ensure, InputError } from "./input";
import { ensure, InputError } from "./input";
import { keepsFacts } from "./rewrite-check";
export function note(author: string, kind: string, text: string, reason = "", image = ""): Note {
  return { id: crypto.randomUUID(), author, kind, text, reason, image, at: new Date().toISOString() };
}
export function insights(s: Studio) {
  return channels.map((c) => ({ channel: c, groups: breakdown(s.posts, c) }));
}
export function observation(s: Studio) {
  return insights(s)
    .map(({ channel, groups }) => {
      const best = groups[0];
      if (!best) return channel + " · 게시 후 72시간이 지난 글의 집계가 아직 없습니다.";
      return (
        channel +
        " · " +
        kindLabel(best.kind) +
        " " +
        best.count +
        "건, 조회수 중앙값 " +
        best.views +
        "회, 답글·댓글 " +
        best.replies +
        "개. " +
        (best.views < 500 || best.count < 2
          ? "아직 판단하기 이릅니다."
          : "같은 유형으로 다른 주제를 다뤄 보세요. 게시한 시간과 주제에 따라 반응도 달라질 수 있습니다.")
      );
    })
    .join("\n");
}
const summaries = (s: Studio, b: Brand) => ({
  name: b.name,
  features: b.features,
  mood: b.mood,
  banned: s.banned,
  strategy: s.strategies[0]?.text,
  memory: s.memory.slice(0, 20).map((m) => m.text),
  metrics: insights(s),
  excluded: s.posts
    .filter((p) => p.status === "제외")
    .slice(0, 10)
    .map((p) => [p.text, p.reason]),
  previous: s.posts.slice(0, 25).map((p) => p.text.slice(0, 120)),
});
export async function advise(b: Brand, s: Studio, question: string, ai?: AiRequest) {
  const reply = await generateText(
    "첫 문장에서 질문에 바로 답합니다. 할 일은 많아도 두 가지만 고르고, 무엇을 언제 올릴지와 이유를 적습니다. 소재함에 쓸 만한 소재가 있으면 그것부터 권합니다. 집계된 수치가 있으면 근거로 대고, 없으면 아직 집계가 없다고 한 문장으로 말한 뒤 72시간 뒤에 무엇을 볼지 적습니다. 집계가 부족할 때 잘될 것이라고 단정하지 않습니다. 제품에 없는 기능이나 사용자 이야기를 예시로 만들지 않습니다. 옆자리 동료에게 말하듯 '~하세요', '~해 보세요'로 쓰고, 같은 말을 되풀이하지 않습니다. 자료의 영어 항목 이름은 쓰지 않습니다. 제목, 굵은 글씨, 표, 구분선 없이 400자 안쪽의 평범한 문단으로 씁니다.",
    { ...summaries(s, b), 소재함: s.notes.slice(0, 20).map((n) => [kindLabel(n.kind), n.text.slice(0, 200)]), question },
    ai,
  );
  return (
    reply ??
    observation(s) +
      "\n\n" +
      (/시간|요일/.test(question)
        ? "같은 유형을 서로 다른 요일에 올리고 72시간 뒤 숫자를 기록하세요."
        : /가입|전환/.test(question)
          ? "글마다 다른 추적 링크를 넣고 클릭과 가입 사이의 이탈을 확인하세요."
          : "다음 글은 소재함에서 확인할 수 있는 기능이나 사용자 반응 하나를 골라 구체적으로 소개해 보세요.")
  );
}
// 기존 분류를 그대로 저장해 이전 게시물과 성과를 비교할 수 있게 한다.
const kinds = ["불편 공감", "기능 소개", "질문", "사용 장면", "서비스 소개"];
// 유형 이름만 주면 모델이 없는 사연을 만든다. 자료 안에서 할 수 있는 일로 풀어 준다.
const angles: Record<string, string> = {
  "불편 공감": "자료에 적힌 불편이나 바꾼 이유에서 시작합니다. 자료에 불편이 적혀 있지 않으면 읽는 사람의 불편을 짐작해 쓰지 않고 기능이 하는 일부터 적습니다.",
  "기능 소개": "기능 하나가 어떻게 움직이는지 적습니다.",
  질문: "기능이 하는 일을 적습니다. 사람마다 이름을 다르게 붙이거나 다르게 고를 것이 자료에 있으면 그것을 묻는 질문 하나로 끝내고, 없으면 묻지 않고 끝냅니다.",
  "사용 장면": "누르거나 넣으면 화면에서 무엇이 나오는지 순서대로 적습니다. 자료에 없는 사용자는 등장시키지 않습니다.",
  "있었던 일": "그 일이 일어난 장면이나 숫자를 첫 줄에 둡니다. 숫자를 쓸 때는 무엇을 센 것인지 같은 줄에 적습니다. 제품 설명은 그 일을 알아듣는 데 필요한 만큼만 덧붙입니다.",
  "서비스 소개": "무엇을 하는 제품인지 적습니다. 쓰는 사람은 자료에 나와 있을 때만 적습니다.",
};

/** AI가 연결되기 전에는 실제 입력에 있는 문장만 고른다. */
function sourceText(source: string, omitted: Set<string>, limit: number, short: boolean, preferWhole: boolean) {
  const whole = source.trim();
  const sentences = whole.split(/(?<=[.!?。！？])\s+|\n+/).map((text) => text.trim()).filter(Boolean);
  const used = (text: string) => [...omitted].some((previous) => previous.includes(text));
  if (preferWhole || sentences.length <= 4 || /신청|모집|모임|참여|행사|참가비/.test(whole))
    return whole.length <= limit && !used(whole) ? whole : "";
  const unused = sentences.filter((text) => /[.!?。！？]$/.test(text) && text.length <= limit && !used(text));
  if (short) unused.sort((a, b) => a.length - b.length);
  return unused[0] ?? "";
}

function compose(
  b: Brand,
  s: Studio,
  slot: Slot,
  author: string,
  index: number,
  material?: Note,
  old?: Post,
  tone = "",
  proven = 0,
): Post {
  const source = material?.text || (old?.source === "직접 작성" ? old.text : old?.source) || b.features;
  const group = breakdown(s.posts, slot.channel)[0];
  const repeat = group && group.views >= 500 && group.count >= 2 && index < proven && kinds.includes(group.kind);
  const kind = old?.kind ?? material?.kind ?? (repeat ? group.kind : kinds[index % kinds.length]);
  const excluded = s.posts.filter((p) => p.reason && p.status === "제외").slice(0, 3);
  const why =
    (material ? "선택한 소재" : repeat ? "게시 후 72시간 반응이 좋았던 유형 다시 시도" : "새로운 유형 시험") +
    " · " +
    (b.mood || "기본 말투") +
    (excluded.length ? " · 제외 사유 " + excluded.map((p) => p.reason).join(", ") : "");
  const omitted = new Set(s.posts.flatMap((p) => [p.text, ...p.history]));
  const short = /짧|간단|간결/.test(tone);
  const limit = slot.channel === "스레드" ? 450 : 1200;
  const event = old?.event ?? (material ? promotion(source, noteAnchor(material))
    : old ? promotion(source, old.date) : projectPromotion(b, s, dateOf()));
  // 이미 게시한 글을 다시 쓸 때는 지난 출시 일정을 따르지 않는다.
  const launch = old?.launch && old.status !== "게시됨" ? { ...old.launch, review: undefined } : undefined;
  const text = launch ? launchCopy(launch, source, limit) : event ? eventCopy(source, slot.channel, omitted, tone, !!old)
    : sourceText(source, omitted, limit, short, Boolean(material));
  return {
    ...slot,
    id: crypto.randomUUID(),
    status: "초안",
    author,
    kind: event ? "행사 안내" : kind,
    source,
    event,
    launch,
    noteId: material?.id ?? old?.noteId,
    tone,
    why: event ? eventLabel(event) + " 게시 · 원문의 일정과 참여 조건을 함께 담았습니다." : why,
    text,
    history: [],
    revision: 0,
    image: material?.image || old?.image || "",
    images: old?.images,
    video: old?.video,
    alt: old?.alt ?? "",
    ai: old?.ai ?? false,
  };
}
async function enhance(b: Brand, s: Studio, batch: Post[], ai?: AiRequest) {
  // 날짜와 신청 조건이 있는 글은 원문을 그대로 조합해 모델이 숫자를 바꾸지 않게 한다.
  const posts = batch.filter((p) => !p.event);
  if (!posts.length) return;
  const raw = await generateText(
    "items의 순서와 개수를 유지해 게시글 본문 문자열 JSON 배열만 반환합니다. 각 글은 그 항목의 source만 근거로 씁니다. focus가 있으면 그 내용만 다룹니다. 다른 항목의 focus나 source에 있는 이야기는 그 글의 몫이므로 끌어오지 않습니다. angle은 글을 푸는 방법입니다. 스레드는 450자 안쪽이고 해시태그를 쓰지 않습니다. 인스타그램은 첫 줄을 완전한 문장으로 쓰고 줄을 나눈 뒤 마지막 줄에 해시태그를 3개에서 5개 붙입니다. 글마다 첫 문장의 짜임을 다르게 하고 previous나 다른 항목과 같은 이야기를 반복하지 않습니다. 제품이 무엇인지 소개하는 글에는 제품 이름을 주어로 넣습니다. 있었던 일이나 기능 하나를 다루는 글은 이름 없이 써도 됩니다. 작성자의 홍보 요청을 그대로 인용하지 않습니다. tone의 수정 요청이 있으면 가장 먼저 따릅니다. goal이 있으면 그 목적에, launch가 있으면 그 게시 시점과 출시일에 맞춥니다. 본문 안에서는 큰따옴표 대신 작은따옴표를 씁니다." + voice(b.mood, posts.map((p) => p.channel), s.casual),
    {
      ...summaries(s, b),
      items: posts.map(({ kind, source, focus, channel, tone, history, goal, launch }) => ({
        kind: kindLabel(kind), ...(angles[kind] && { angle: angles[kind] }), source, ...(focus && { focus }), channel, tone, history, ...(goal && { goal: goal + ". " + aims[goal] }), ...(launch && { launch: launchAim(launch) }),
      })),
    },
    ai,
  );
  if (!raw) return;
  const texts = JSON.parse(raw.replace(/^```(?:json)?|```$/g, "").trim());
  ensure(Array.isArray(texts) && texts.length === posts.length, "초안 수가 맞지 않습니다. 다시 시도해 주세요.");
  posts.forEach((p, i) => {
    ensure(typeof texts[i] === "string" && texts[i].trim() && texts[i].length <= 5000);
    p.text = p.channel === "스레드" ? joinShortLines(texts[i].trim()) : texts[i].trim();
    ensure(!p.launch || launchDatesMatch(p.text, p.launch, p.source), "출시일과 다른 날짜가 있어 저장하지 않았습니다. 다시 시도해 주세요.");
  });
}
// 뒤 묶음이 실패하면 완성한 묶음만 남긴다. 실패한 묶음의 기본 문안은 게시하지 않는다.
async function enhanceBatches(b: Brand, s: Studio, drafts: Post[], ai?: AiRequest) {
  for (let i = 0; i < drafts.length; i += 6) {
    try {
      await enhance(b, s, drafts.slice(i, i + 6), ai);
    } catch (error) {
      if (!i) throw error;
      const remaining = drafts.length - i;
      drafts.splice(i);
      const reason = error instanceof InputError ? error.message : "AI 응답을 확인하지 못했습니다.";
      return remaining + "개는 처리하지 못했습니다. " + reason;
    }
  }
}

/** 설명을 글 하나로 다룰 수 있는 단위로 나눈다. 누가 쓰는지만 적은 문장은 앞 문장에 붙인다. */
const facts = (features: string) => sentences(features).reduce<string[]>((list, line) =>
  list.length && /(?:씁니다|써요|사용합니다|사용해요)[.!]?$/.test(line.trim()) && /^(?:주로|\S+(?:이|가)\s)/.test(line.trim())
    ? [...list.slice(0, -1), list.at(-1) + " " + line.trim()] : [...list, line.trim()], []);
type Topic = { slot: Slot; note?: Note; focus?: string };
/** 덜 쓴 소재부터 고르고 같은 소재는 한 번에 채널마다 한 번만 쓴다. */
function assignTopics(targets: Slot[], notes: Note[], b: Brand, posts: Post[]): Topic[] {
  const pool = [...notes.map((note) => ({ note, focus: undefined })), ...facts(b.features).map((focus) => ({ note: undefined, focus }))]
    .map((topic) => ({ ...topic, uses: posts.filter((p) => p.status !== "제외" && (topic.note ? p.noteId === topic.note.id : p.focus === topic.focus)).length, channels: new Set<string>() }));
  return targets.flatMap((slot) => {
    const [topic] = pool.filter((t) => !t.channels.has(slot.channel)).sort((x, y) => x.uses - y.uses);
    if (!topic) return [];
    topic.uses++;
    topic.channels.add(slot.channel);
    return [{ slot, note: topic.note, focus: topic.focus }];
  });
}

export async function generate(
  b: Brand,
  s: Studio,
  author: string,
  options: { material?: Note; original?: Post; channel?: Slot["channel"]; from?: string; days?: number; fresh?: Note; onPartial?: (reason: string) => void; onMissing?: (reason: string) => void } = {},
  ai?: AiRequest,
) {
  const { material, original, fresh, channel = "스레드", from = addDays(dateOf(), 1), days } = options;
  const projectEvent = projectPromotion(b, s, dateOf());
  const targets =
    material || original
      ? [{ channel: original?.channel ?? channel, date: original?.launch && original.status === "제외" ? original.date : from, time: "10:00" }]
      : slots(s, from, days).filter((x) => !s.posts.some((p) => p.status !== "제외" && sameSlot(p, x)));
  const batch: Post[] = [];
  // 방금 적은 일은 아직 소재함에 없다. 맨 앞에 두어 첫 글부터 쓴다.
  const materials = [...(fresh ? [fresh] : []), ...s.notes.filter((n) => n.kind !== "스레드 레퍼런스")];
  // AI가 쓸 때는 글마다 다른 소재를 맡긴다. 맡길 소재가 없으면 지어내지 않고 비워 둔다.
  const topics = ai && !material && !original && !projectEvent ? assignTopics(targets, materials, b, s.posts) : undefined;
  for (const [i, slot] of targets.entries()) {
    const topic = topics?.find((t) => t.slot === slot);
    if (topics && !topic) continue;
    const item =
      topics ? topic?.note : material ?? (!original && !projectEvent && i % 5 === (fresh ? 0 : 1) ? materials[Math.floor(i / 5) % Math.max(materials.length, 1)] : undefined);
    const p = compose(
      b,
      { ...s, posts: [...batch, ...s.posts] },
      slot,
      author,
      i,
      item,
      original,
      original?.reason,
      targets.length - Math.round(targets.length * 0.3),
    );
    if (topic?.focus) p.focus = topic.focus;
    if (material || original) {
      const taken = s.posts.filter((q) => q.status !== "제외");
      if (taken.some((q) => sameSlot(q, p))) {
        const free = nextFreeTime(p, taken);
        if (!free) continue;
        p.time = free;
      }
    }
    if (p.event && (!beforeEvent(p, p.event) || !p.text)) continue;
    batch.push(p);
  }
  const partial = await enhanceBatches(b, s, batch, ai);
  const missing = topics ? targets.length - topics.length : 0;
  if (missing > 0) options.onMissing?.("소재가 부족해 " + missing + "개는 만들지 않았습니다. 최근에 처음 생긴 일이나 바꾼 것을 소재함에 적어 주세요.");
  if (partial) options.onPartial?.(partial);
  const used = new Set(s.posts.flatMap((p) => [p.text, ...p.history]));
  const unique = batch.filter((p) => {
    if (!p.text || used.has(p.text)) return false;
    used.add(p.text);
    return true;
  });
  if (unique.length) {
    s.posts.unshift(...unique);
    notify(s, "초안", "새 초안 " + unique.length + "개를 검토해 주세요.", "drafts");
  }
  return unique;
}
/** 소재 하나로 출시 전, 당일, 이후에 올릴 글을 따로 만든다. */
export async function launchBundle(b: Brand, s: Studio, material: Note, date: string, channel: Slot["channel"], author: string, ai?: AiRequest) {
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date && date > dateOf(), "출시일은 내일부터 고를 수 있습니다.");
  ensure(!promotion(material.text, noteAnchor(material)), "행사 모집 글은 '초안 만들기'로 만들어 주세요. 행사 일정에 맞춰 게시일을 정합니다.");
  ensure(!s.posts.some((p) => p.launch && p.noteId === material.id && !["제외", "게시됨"].includes(p.status)),
    "이 소재로 만든 출시 글이 이미 있습니다. 출시일은 초안 검토에서 바꿀 수 있습니다.");
  const id = crypto.randomUUID();
  const taken: Slot[] = s.posts.filter((p) => p.status !== "제외");
  const posts = launchPlan(date).map(({ step, date: at }): Post => {
    const slot = { channel, date: at, time: String(s.start).padStart(2, "0") + ":00" };
    const time = taken.some((p) => sameSlot(p, slot)) ? nextFreeTime(slot, taken) : slot.time;
    ensure(time, at + "에 비어 있는 게시 시간이 없습니다. 예약을 확인해 주세요.");
    const launch = { id, step, date };
    return {
      ...slot, time, launch, id: crypto.randomUUID(), status: "초안", author, kind: step, source: material.text, noteId: material.id,
      text: launchCopy(launch, material.text, channel === "스레드" ? 450 : 1200),
      why: "출시일 " + date + "에 맞춘 " + step + " 글입니다. 글마다 따로 수정하고 승인할 수 있습니다.",
      history: [], revision: 0, image: material.image, alt: "", ai: false,
    };
  });
  await enhance(b, s, posts, ai);
  const used = new Set(s.posts.flatMap((p) => [p.text, ...p.history]));
  ensure(posts.every((p) => p.text && !used.has(p.text)) && new Set(posts.map((p) => p.text)).size === posts.length,
    "서로 다른 글을 만들 내용이 부족합니다. 소재에 기능과 사용 방법을 짧은 문장으로 나눠 적어 주세요.");
  return posts;
}
export async function remake(b: Brand, s: Studio, posts: Post[], tone: string, ai?: AiRequest) {
  const drafts: Post[] = [];
  for (const p of posts) {
    ensure(!p.parts, "긴 글에서 나눈 초안은 직접 수정해 주세요.");
    ensure(p.status === "초안" && p.revision < 10, "초안마다 최대 10회까지 다시 만들 수 있습니다.");
    const { channel, date, time } = p;
    const next = compose(b, { ...s, posts: [...s.posts, ...drafts] }, { channel, date, time }, p.author, 0, undefined, p, tone);
    ensure(!next.event || beforeEvent(p, next.event), "행사 전으로 게시 시간을 먼저 바꿔 주세요.");
    drafts.push({ ...p, event: next.event, eventReview: false, launch: next.launch, text: next.text,
      why: next.why, history: [...p.history, p.text], tone, revision: p.revision + 1 });
  }
  const partial = await enhanceBatches(b, s, drafts, ai);
  ensure(
    drafts.every((p) => Boolean(p.text) && !p.history.includes(p.text) && !s.posts.some((q) => q.id !== p.id && q.text === p.text)) &&
      new Set(drafts.map((p) => p.text)).size === drafts.length,
    "다른 내용을 만들 소재가 부족합니다. 소재를 추가하거나 직접 수정해 주세요.",
  );
  drafts.forEach((draft, index) => Object.assign(posts[index], draft));
  return { count: drafts.length, partial };
}
/** 원하는 날부터 7일 안에서 비어 있는 게시 시간을 찾는다. */
export function openSlot(s: Studio, { channel, date, time }: Slot): Slot {
  const taken = s.posts.filter((p) => p.status !== "제외");
  for (let i = 0; i < 7; i++) {
    const next = { channel, date: addDays(date, i), time };
    const free = taken.some((p) => sameSlot(p, next)) ? nextFreeTime(next, taken) : time;
    if (free) return { ...next, time: free };
  }
  throw new InputError("7일 안에 비어 있는 게시 시간이 없습니다. 예약을 확인해 주세요.");
}
const aims: Record<Goal, string> = {
  인지도: "처음 보는 사람이 무엇을 하는 제품인지 알게 합니다. 제품 이름과 하는 일을 첫 문장에 두고, 그 제품으로 할 수 있는 일을 original과 다른 문장으로 말하며 끝냅니다.",
  참여: "읽은 사람이 자기 경험을 답할 수 있게 합니다. 끝에는 답글로 답하기 쉬운 구체적인 질문 하나를 둡니다.",
  가입: "써 볼 이유를 하나 말하고 끝에서 가입해 써 보라고 직접 권합니다. 무료 체험이나 가격이 원문에 있으면 그 조건을 권하는 문장에 넣습니다.",
};
// 해시태그만 있는 줄은 행동 유도 문구로 보지 않는다.
const spoken = (text: string) => sentences(text.trim()).map((line) => line.trim()).filter((line) => !/^(?:#\S+\s*)*$/.test(line));

/** 원본은 그대로 두고 첫 문장과 행동 유도 문구를 목적에 맞춘 새 초안을 만든다. */
export async function rewriteFor(b: Brand, s: Studio, original: Post, goal: Goal, author: string, ai?: AiRequest): Promise<Post> {
  ensure(original.status === "초안", "초안만 목적에 맞춰 다시 쓸 수 있습니다.");
  ensure(!original.parts, "긴 글에서 나눈 초안은 직접 수정해 주세요.");
  ensure(!original.launch?.review, "출시일이 바뀌었습니다. 본문을 먼저 확인해 주세요.");
  ensure(!original.event && !original.eventReview, "행사 안내 글은 일정과 참여 조건을 지키기 위해 직접 수정해 주세요.");
  const source = original.source === "직접 작성" ? original.text : original.source;
  const raw = await generateText(
    "original을 goal에 맞춰 다시 씁니다. 첫 문장과 마지막 문장은 original과 반드시 다르게 새로 쓰고, 가운데의 제품 설명은 뜻을 그대로 둡니다. 마지막 문장은 원문에 있는 것만으로 쓰고, 원문에 없는 프로필·링크·다음 소식은 안내하지 않습니다. original과 source에 있는 사실만 씁니다. 숫자와 링크는 원문 그대로 옮기고 original의 금액과 결제 주기, 링크는 빠뜨리지 않습니다. 스레드는 450자 안쪽이고 해시태그를 쓰지 않습니다. 인스타그램은 본문과 해시태그로 씁니다. 다시 쓴 본문만 반환합니다." + voice(b.mood, [original.channel], s.casual),
    { ...summaries(s, b), channel: original.channel, kind: kindLabel(original.kind), goal: goal + ". " + aims[goal], original: original.text, source,
      ...(original.launch && { launch: launchAim(original.launch) }) },
    ai,
  );
  ensure(raw, "목적별로 다시 쓰려면 프로젝트 설정에서 AI를 연결해 주세요.");
  const text = original.channel === "스레드" ? joinShortLines(raw.trim()) : raw.trim();
  const before = spoken(original.text), after = spoken(text);
  ensure(text.length <= 5000 && after.length && after[0] !== before[0] && after.at(-1) !== before.at(-1),
    "첫 문장과 행동 유도 문구가 바뀌지 않았습니다. 다시 시도해 주세요.");
  // 숫자와 금액, 링크는 모델에게 맡기지 않고 코드로 대조한다.
  const known = [original.text, source, b.name, b.features].join("\n");
  ensure(keepsFacts(original.text, known, text),
    "원문의 금액·숫자·링크가 바뀌거나 빠져서 저장하지 않았습니다. 다시 시도해 주세요.");
  const { channel, time } = original;
  const slot = openSlot(s, { channel, time, date: instant(original) > Date.now() ? original.date : addDays(dateOf(), 1) });
  const { kind, noteId, image, images, video, alt, ai: generated, thread, launch } = original;
  return {
    ...slot, kind, noteId, image, images, video, alt, ai: generated, thread, launch,
    id: crypto.randomUUID(), status: "초안", author, goal, text, source: original.source,
    why: goal + " 목적에 맞춰 첫 문장과 행동 유도 문구를 바꿨습니다. 원본 초안은 그대로 있습니다.",
    history: [], revision: 0,
  };
}
export function report(s: Studio, start: number, end: number) {
  const rows = s.posts.filter((p) => p.published && Date.parse(p.published) >= start && Date.parse(p.published) < end);
  const visits = s.dashboard.ga4?.filter(
    (r) => r.group === "날짜별 방문 / 가입" && r.label >= dateOf(start) && r.label < dateOf(end),
  );
  const ga = visits?.length
    ? "GA4 수집일 " +
      visits.length +
      "일 · 방문 " +
      visits.reduce((a, v) => a + v.value, 0) +
      "회 · 가입 " +
      visits.reduce((a, v) => a + (v.extra ?? 0), 0) +
      "건 (사이트 전체)\n"
    : "";
  return (
    ga +
    channels
      .map((c) => {
        const group = rows.filter((p) => p.channel === c);
        const m = group.flatMap((p) => (p.latest ? [p.latest] : []));
        const earlier = s.posts.filter(
          (p) =>
            p.channel === c && p.published && Date.parse(p.published) >= start - (end - start) && Date.parse(p.published) < start,
        );
        const ranked = group.filter((p) => p.snapshot).sort((a, b) => b.snapshot!.replies - a.snapshot!.replies);
        const show = (p: Post) => p.text.slice(0, 24) + " · 답글 " + p.snapshot!.replies + "개";
        const rank = ranked.length
          ? "\n답글 상위 · " +
            ranked.slice(0, 3).map(show).join(" / ") +
            (ranked.length > 3 ? "\n하위 · " + ranked.slice(3).reverse().slice(0, 3).map(show).join(" / ") : "")
          : "";
        return (
          c +
          " · 이전 기간 " +
          earlier.length +
          "개 · 게시 " +
          group.length +
          "개, 수집 " +
          m.length +
          "개" +
          (m.length
            ? " · 조회 " + m.reduce((a, v) => a + v.views, 0) + "회 · 답글·댓글 " + m.reduce((a, v) => a + v.replies, 0) + "개"
            : "") +
          "\n" +
          breakdown(group, c)
            .map(
              (g) =>
                kindLabel(g.kind) +
                " " +
                g.count +
                "건 · 조회수 중앙값 " +
                g.views +
                " · 답글 중앙값 " +
                g.replies +
                " · " +
                (g.count < 3 ? "데이터 더 모으기" : g.replies ? "같은 유형 더 시도하기" : "다른 유형도 시도하기"),
            )
            .join("\n") +
          rank
        );
      })
      .join("\n") +
    "\n" +
    dateOf(start) +
    " ~ " +
    dateOf(end - day)
  );
}
