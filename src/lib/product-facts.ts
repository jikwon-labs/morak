import { stamp, type Brand, type Studio } from "./studio";

const price = /\d[\d,]*(?:\.\d+)?\s*(?:만|천)?\s*원|[₩$]\s*\d[\d,]*(?:\.\d+)?|무료|유료/g;
// 금액 뒤의 이용 안내는 별도 기능 주장으로 세지 않는다.
const usage = /(?<=\d원|만원|천원|무료|유료|\d)에(?:(?:쓸|이용할|사용할)수있(?:어요|습니다)|(?:써|이용해|사용해)보세요)[.!?。]*$/;
const launch = /출시|베타|오픈|공개예정|정식공개|사전예약|사전등록/;
const feature = /기능|연동|내보내기|다운로드|업로드|자동화|저장|추가했/;

function featureVerbs(text: string) {
  return [...text.matchAll(/미?지원|제공|(?:이용|사용)불?가능|수(?=있|없(?!이))/g)].filter((match) => {
    if (match[0] !== "수") return true;
    // 한글 완성형의 종성 28개 중 ㄹ은 8번이다. '볼 수', '읽을 수' 등을 함께 찾는다.
    const syllable = text.charCodeAt(match.index - 1);
    return syllable >= 0xac00 && syllable <= 0xd7a3 && (syllable - 0xac00) % 28 === 8;
  });
}

export const kinds = ["가격", "출시", "기능"] as const;
type Kind = typeof kinds[number];

export function factKinds(text: string) {
  const compact = text.replace(/\s+/g, "");
  const found: Kind[] = [];
  if (compact.match(price) || /가격|요금|비용/.test(compact)) found.push("가격");
  if (launch.test(compact)) found.push("출시");
  const claim = found.includes("가격") ? compact.replace(usage, "") : compact;
  if (feature.test(claim) || featureVerbs(claim).length) found.push("기능");
  return found;
}

function sentences(text: string) {
  return text.split(/\n+|(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
}

function normalize(text: string) {
  return text.replace(/(\d),(?=\d{3})/g, "$1").replace(/\s+|[.!?。]+$/g, "").toLowerCase();
}

type Evidence = { source: string; quote: string; url?: string };
type Finding = { claim: string; kind: Kind; status: "자료와 일치" | "자료와 다름" | "확인할 자료 없음"; evidence: Evidence[] };

// 금액이 하나이고 요금제와 결제 주기를 구분할 수 있는 문장만 비교한다.
function priceValue(text: string) {
  const amounts = text.match(price);
  if (amounts?.length !== 1 || /체험|할인|부터|이상|이하|최대|최소|아니|않/.test(text)) return;
  const amount = amounts[0];
  const [prefix, suffix] = text.replace(usage, "").split(amount);
  const ending = /^(?:\/([월연년주])|\(([월연년주])\))?(?:입니다|이에요|예요|이다|으로시작하세요|이면충분(?:해요|합니다))?$/.exec(suffix);
  if (!ending) return;
  const period = (ending[1] ?? ending[2] ?? "").replace("년", "연");
  const subject = prefix.replace(/매월|매달|월간|한달에|월에/g, "월").replace(/연간|매년/g, "연").replace(/매주/g, "주")
    .replace(/(?:요금제|가격|요금|비용|플랜|[은는이가]|[:·])+(?=[월연주]?$)/, "");
  if (period && /[월연주]$/.test(subject)) return;
  const number = parseFloat(amount.replace(/^[₩$]/, ""));
  const value = amount === "무료" ? 0 : amount === "유료" ? "유료" :
    number * (amount.includes("만") ? 10000 : amount.includes("천") ? 1000 : 1);
  return { subject: subject + period, value: (amount.includes("$") ? "$" : "원") + value };
}

function valueOf(text: string, kind: Kind) {
  if (kind === "가격") return priceValue(text);
  if (kind === "출시") {
    const subject = text.split(launch)[0].replace(/(?:정식|이미|아직|미|[은는이가을를])+$|^지금/g, "");
    if (/예정|준비|사전|미출시|출시전|출시하지않/.test(text)) return { subject, value: "예정" };
    if (/베타/.test(text)) return { subject, value: "베타" };
    if (/출시했|출시됐|출시완료|출시되었|출시중|정식출시|정식공개|오픈했/.test(text)) return { subject, value: "출시" };
  } else {
    // 한 문장에 서술어가 여러 개면 어느 기능을 부정하는지 단정하지 않는다.
    const verbs = featureVerbs(text);
    if (verbs.length !== 1 || /예정|계획|준비/.test(text)) return;
    const verb = verbs[0][0];
    const index = verbs[0].index;
    const target = text.slice(0, index);
    const ending = text.slice(index + verb.length);
    const subject = verb === "수" ? target.replace(/할$/, "") : target.replace(/(?:기능|[은는이가을를])+$/, "");
    if (!subject) return;
    // '지원해 번거로움이 없다'에서 '없다'는 지원 여부와 관계가 없다.
    const negated = /^(?:하지않|하지못|안[함해합]|[이가은는]?(?:되지않|없|중단|종료|불가능))/.test(ending);
    if (/미지원|불가능/.test(verb) || negated) return { subject, value: "미지원" };
    if (/^(?:합니다|해요|한다|됩니다|돼요|있습니다|있어요|있다|있음)?$/.test(ending) ||
      /^해(?!야|도|주|제)/.test(ending)) return { subject, value: "지원" };
  }
}

function facts(text: string) {
  const normalized = normalize(text);
  return factKinds(text).map((kind) => ({ kind, normalized, value: valueOf(normalized, kind) }));
}

export function checkFacts(text: string, brand: Brand, studio: Studio): Finding[] {
  const sources: { evidence: Evidence; fact: ReturnType<typeof facts>[number] }[] = [];
  function add(text: string, source: string, url?: string) {
    for (const quote of sentences(text)) {
      for (const fact of facts(quote)) sources.push({ evidence: { source, quote, url }, fact });
    }
  }
  const page = studio.servicePage;
  if (page && page.url === brand.link_url) {
    for (const line of page.lines) add(line, "서비스 페이지 · " + stamp(page.at), page.url);
  }
  add(brand.features, "서비스 설명");
  for (const n of studio.notes) {
    // 페이지에서 저장한 문장은 과거 기록이다. 현재 값은 위에서 읽은 페이지로 확인한다.
    if (n.kind === "스레드 레퍼런스" || n.kind === "피드" || n.reason.startsWith("서비스 페이지 · ")) continue;
    add(n.text, "소재함 · " + n.kind + " · " + stamp(n.updated ?? n.at));
  }
  return [...new Set(sentences(text))].flatMap((claim) => facts(claim).map(({ kind, normalized, value: a }): Finding => {
    const matches: Evidence[] = [], differences: Evidence[] = [];
    for (const { fact, evidence } of sources) {
      if (kind !== fact.kind) continue;
      const b = fact.value;
      if (normalized === fact.normalized) matches.push(evidence);
      else if (a && b && a.subject === b.subject) {
        if (a.value === b.value) {
          // 출시 상태가 같아도 출시일이 다를 수 있다.
          if (kind !== "출시") matches.push(evidence);
        } else if (kind !== "가격" || (a.value[0] === b.value[0] &&
          (![a.value, b.value].includes("원유료") || [a.value, b.value].includes("원0")))) differences.push(evidence);
      }
    }
    const status = differences.length ? "자료와 다름" : matches.length ? "자료와 일치" : "확인할 자료 없음";
    return { claim, kind, status, evidence: [...differences.slice(0, 2), ...matches.slice(0, 2)] };
  }));
}
