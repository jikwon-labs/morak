type Price = { period: string; amount: string };

const period = String.raw`매월|매달|월정액|월간|한\s*달(?:에)?|(?<![\d\s])월|(?<!\d)\s월|^월|매년|연간|(?<![가-힣])연|매주|(?<![가-힣])주|\d+\s*개월(?:에)?|\d+\s*년(?:에)?`;
const pricePattern = new RegExp(
  `(?:(${period})\\s*(?:(?:이용|구독)?(?:요금|료|가격|비용)\\s*[은는이가]?)?\\s*)?` +
  String.raw`(?:([₩$])\s*(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(만|천)?\s*(원|달러))` +
  String.raw`(?:\s*[/(]\s*(월|연|년|주|\d+\s*개월))?|무료|유료`, "g");
const linkPattern = /(?:https?:\/\/|www\.)[\x21-\x7e]+|(?<![\w.-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#][\x21-\x7e]*)?/gi;

function periodName(value = "") {
  const text = value.replace(/\s+/g, "");
  const count = parseInt(text);
  if (count) return /개월/.test(text) ? (count === 1 ? "월" : count === 12 ? "연" : count + "개월") : count === 1 ? "연" : count + "년";
  return /월|달/.test(text) ? "월" : /연|년/.test(text) ? "연" : /주/.test(text) ? "주" : "";
}

/** 금액은 결제 주기와 함께 읽는다. "월 3,900원"과 "매월 3900원"은 같고 "연 3,900원"은 다르다. */
export function prices(text: string): Price[] {
  return [...text.matchAll(pricePattern)].map(([whole, before, symbol, prefixed, number, scale, unit, after]) => {
    const digits = prefixed ?? number;
    if (!digits) return { period: "", amount: whole };
    const value = Number(digits.replaceAll(",", "")) * (scale === "만" ? 10000 : scale === "천" ? 1000 : 1);
    return { period: periodName(before ?? after), amount: (symbol === "$" || unit === "달러" ? "$" : "원") + value };
  });
}

/** 프로토콜과 www, 뒤에 붙은 조사와 문장부호를 빼고 비교한다. */
export function links(text: string) {
  return (text.match(linkPattern) ?? []).map((link) => {
    const [, host, path] = link.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[.,!?;:'")\]]+$/, "").match(/^([^/?#]*)(.*)$/)!;
    return host.toLowerCase() + path.replace(/\/$/, "");
  });
}

const numbers = (text: string) =>
  (text.replace(linkPattern, " ").replace(pricePattern, " ").match(/\d+(?:[.,:]\d+)*/g) ?? []).map((n) => n.replace(/,(?=\d{3})/g, ""));

/** 원문에 없는 숫자·금액·링크가 생기거나 원래 글의 금액·링크가 빠지면 false. */
export function keepsFacts(original: string, known: string, text: string) {
  const same = (a: Price) => (b: Price) => a.amount === b.amount && a.period === b.period;
  const knownPrices = prices(known), nextPrices = prices(text);
  const knownLinks = links(known), nextLinks = links(text);
  const knownNumbers = numbers(known);
  return numbers(text).every((n) => knownNumbers.includes(n)) &&
    nextLinks.every((link) => knownLinks.includes(link)) &&
    links(original).every((link) => nextLinks.includes(link)) &&
    // 주기를 한 번 밝힌 금액은 같은 글에서 주기 없이 다시 써도 된다.
    nextPrices.every((p) => knownPrices.some(same(p)) ||
      (!p.period && nextPrices.some((q) => q.period && q.amount === p.amount))) &&
    prices(original).every((p) => nextPrices.some((q) => (p.period ? same(p)(q) : p.amount === q.amount)));
}
