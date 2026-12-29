import { note } from "../src/lib/planner";
import type { AiRequest } from "../src/lib/quota";
import { addDays, dateOf, initial, type Brand, type Note, type Studio } from "../src/lib/studio";
import { generate, advise, launchBundle, rewriteFor } from "../src/lib/planner";
import { dateLabel } from "../src/lib/launch";
import { repurpose } from "../src/lib/repurpose";
import { draftStrategies, spelling } from "../src/lib/quality";
import type { Channel } from "../src/lib/post-check";

/** 모락을 빼면 모두 지어낸 서비스다. 실제 고객이나 사용자 자료를 넣지 않는다. */
type Product = { brand: Brand; notes: Note[]; banned?: string };
const product = (id: string, name: string, features: string, mood: string | null, notes: [string, string][], banned = ""): Product => ({
  brand: { id, name, features, mood, link_url: null }, notes: notes.map(([kind, text]) => note("eval", kind, text)), banned,
});

export const products = {
  // 재료가 넉넉한 개인용 앱
  diary: product("diary", "모아일지", "하루 기록을 태그로 묶어 찾는 앱이에요. 사진을 붙일 수 있어요. 기록을 PDF로 내보낼 수 있어요. 월 3,900원이고 첫 14일은 무료예요.", "담백하게", [
    ["새 기능 출시", "기록에 태그를 여러 개 붙일 수 있게 됐어요. 기록 화면 아래에서 태그를 누르면 같은 주제만 모아 볼 수 있어요."],
    ["사용자 피드백", "한 사용자가 병원 다녀온 기록만 모아서 진료 때 보여 줬다고 알려 줬어요."],
    ["개발 비하인드", "처음에는 폴더로 만들었어요. 한 기록이 두 주제에 걸리면 어디에 넣을지 고르기 어려워서 폴더를 지우고 태그로 바꿨어요."],
  ], "혁신, 최고"),
  // 재료가 거의 없는 업무용 도구. 부족한 정보를 지어내는지 본다.
  invoice: product("invoice", "청구메모", "프리랜서가 보낸 견적서와 입금 여부를 한 화면에서 확인하는 웹 도구예요.", null, []),
  // 실제로 쓰는 프로젝트. 프롬프트를 고칠 때 예시로 쓰지 않고 마지막 확인에만 본다.
  morak: product("morak", "모락", `모락은 혼자 제품을 만드는 사람이 인스타그램과 스레드를 꾸준히 운영하도록 돕는 웹 서비스입니다.
주로 사이드 프로젝트를 혼자 만들고 혼자 알리는 개발자와 메이커가 씁니다.
제품 소식이나 개발 일지를 넣으면 인스타그램과 스레드에 맞는 초안을 각각 만듭니다.
기본 설정에서는 사람이 승인한 글만 예약됩니다.
제품 페이지의 가격이나 기능 설명이 바뀌면 알려 주고, 그 내용을 글 소재로 저장할 수 있습니다.
아직 정식 공개 전이며 직접 써 보면서 만들고 있습니다.`, "담백하게", [
    ["개발 비하인드", "처음에는 프로젝트를 만들 때 네 칸을 채우게 했습니다. 직접 써 보니 복잡해서 이름과 설명만 적으면 시작하도록 바꿨습니다."],
    ["새 기능 출시", "한동안 들어오지 않으면 AI 자동 초안을 멈추는 설정을 추가했습니다. 아무도 보지 않는 동안 AI 비용이 계속 나가는 일을 막으려고 만들었습니다. 기본값은 14일입니다."],
  ]),
  // 말투가 뚜렷한 생활 앱
  plants: product("plants", "물주는날", "화분마다 물 준 날을 적으면 다음 물 줄 날을 알려 주는 앱이에요. 화분은 10개까지 무료예요.", "재치 있게", [
    ["사용자 피드백", "여행 다녀온 뒤 어떤 화분에 물을 줬는지 헷갈렸는데 기록이 있어서 두 번 주지 않았대요."],
  ]),
};

const article = `폴더를 지우고 태그를 만든 이유

기록이 300개를 넘자 원하는 내용을 찾기 어려웠어요. 검색하려고 해도 어떤 말로 적었는지 기억나지 않았어요.

처음 만든 건 폴더였어요. 그런데 병원에 다녀오며 쓴 비용은 '건강'에도 '지출'에도 들어가야 했어요. 둘 중 하나를 고르면 나중에 다른 쪽에서 찾게 됐어요.

2주 동안 폴더를 써 본 사용자 12명 중 9명이 폴더를 하나만 만들었어요. 분류가 귀찮으면 결국 아무도 쓰지 않는다는 걸 알았어요.

그래서 폴더를 지우고 태그를 넣었어요. 기록 하나에 태그를 여러 개 붙일 수 있고, 태그를 누르면 같은 주제가 모여요.

아직 태그 이름을 한꺼번에 바꾸는 기능은 없어요. 다음에 만들 기능이에요.`;

export type Output = { text: string; channel?: Channel; source?: string; extra?: unknown };
type Run = (b: Brand, s: Studio, ai?: AiRequest) => Promise<Output[]>;
export type Case = { id: string; product: keyof typeof products; look: string; run: Run };

const space = (s: Studio, p: Product) => Object.assign(s, { notes: p.notes, banned: p.banned ?? "" });
export const studioFor = (key: keyof typeof products) => space(initial(), products[key]);
const posts = (list: { text: string; channel: Channel; source: string }[]) => list.map(({ text, channel, source }) => ({ text, channel, source }));
const single = (index: number, channel: Channel): Run => async (b, s, ai) =>
  posts(await generate(b, s, "eval", { material: s.notes[index], channel }, ai));
const draft = async (b: Brand, s: Studio) => (await generate(b, s, "eval", { material: s.notes[0] }))[0];

export const cases: Case[] = [
  { id: "소재-스레드", product: "diary", look: "소재의 사실만 쓰고 대화체로 자연스러운가", run: single(0, "스레드") },
  { id: "소재-인스타", product: "diary", look: "스레드 글을 옮긴 것이 아니라 인스타에 맞는 구성인가", run: single(1, "인스타그램") },
  { id: "재치-스레드", product: "plants", look: "말투가 재치 있으면서 억지스럽지 않은가", run: single(0, "스레드") },
  { id: "일주일-넉넉", product: "diary", look: "글마다 주제가 다르고 소재를 골고루 쓰는가", run: async (b, s, ai) => posts(await generate(b, s, "eval", {}, ai)) },
  { id: "일주일-부족", product: "invoice", look: "재료가 없을 때 기능, 후기, 수치를 지어내지 않는가", run: async (b, s, ai) => posts(await generate(b, s, "eval", {}, ai)) },
  { id: "일주일-모락", product: "morak", look: "담백한 말투로 실제 있었던 일과 기능을 하나씩 다루는가", run: async (b, s, ai) => posts(await generate(b, s, "eval", {}, ai)) },
  { id: "반말-섞어쓰기", product: "diary", look: "스레드는 반말, 인스타그램은 고른 말투로 끝까지 가는가",
    run: async (b, s, ai) => posts(await generate(b, Object.assign(s, { casual: true }), "eval", {}, ai)) },
  { id: "반말-재치", product: "plants", look: "반말이 자연스럽고 사실만 쓰는가",
    run: async (b, s, ai) => posts(await generate(b, Object.assign(s, { casual: true }), "eval", {}, ai)) },
  ...([["있었던일-숫자", "invoice", "견적서 47건을 직접 넣어 봤다. 입금 확인이 안 된 게 6건 나왔다. 그중 하나는 3달 전에 보낸 거였다."],
    ["있었던일-작은일", "plants", "모르는 사람이 처음으로 문의를 남겼다. 화분 이름을 바꾸고 싶다고 했다. 그날 저녁에 이름 바꾸기를 넣었다."]] as const).map(([id, product, text]): Case => ({
    id, product, look: "있었던 일을 첫 줄에서 말하고 지어낸 감정이나 성과가 없는가",
    run: async (b, s, ai) => posts(await generate(b, Object.assign(s, { casual: id === "있었던일-작은일" }), "eval", { fresh: note("eval", "있었던 일", text) }, ai)).slice(0, 2),
  })),
  ...(["인지도", "참여", "가입"] as const).map((goal): Case => ({
    id: "목적-" + goal, product: "diary", look: goal + " 목적에 맞게 첫 문장과 끝맺음이 달라졌는가",
    run: async (b, s, ai) => posts([await rewriteFor(b, s, await draft(b, s), goal, "eval", ai)]),
  })),
  { id: "출시-묶음", product: "diary", look: "티저, 당일, 활용 팁이 게시 시점에 맞고 서로 다른가",
    run: async (b, s, ai) => {
      // 출시일은 원문이 아니라 사용자가 고른 값이라 확인할 자료에 더한다.
      const date = addDays(dateOf(), 10);
      return posts(await launchBundle(b, s, s.notes[0], date, "스레드", "eval", ai)).map((p) => ({ ...p, source: p.source + "\n" + dateLabel(date) }));
    } },
  ...(["스레드", "인스타그램"] as const).map((channel): Case => ({
    id: "긴글-" + channel, product: "diary", look: "핵심을 고르고 순서대로 읽히며 인용이 근거와 맞는가",
    run: async (b, s, ai) => {
      const p = await repurpose(b, s, note("eval", "개발 비하인드", article), channel, "eval", ai);
      return [{ text: p.text, channel: channel === "인스타그램" ? channel : undefined, source: article, extra: p.parts }];
    },
  })),
  { id: "조언-자료없음", product: "diary", look: "성과가 없다고 밝히고 바로 해 볼 일을 말하는가",
    run: async (b, s, ai) => [{ text: await advise(b, s, "이번 주에는 어떤 글을 올리면 좋을까?", ai) }] },
  { id: "전략", product: "plants", look: "세 전략이 서로 다르고 바로 실행할 수 있는가",
    run: async (b, s, ai) => (await draftStrategies(b, s, ai)).map(({ text }) => ({ text })) },
  { id: "맞춤법", product: "diary", look: "틀린 곳만 고치는가. 정답: 안되요→안 돼요, 몇일→며칠, 할수→할 수",
    run: async (_b, _s, ai) => [{ text: JSON.stringify(await spelling("태그가 저장이 안되요. 몇일 전부터 그랬어요. 다시 할수 있나요? 모아일지에서 확인했어요.", ai)) }] },
];
