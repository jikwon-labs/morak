export type Card = { title: string; body: string };

const skipped = /^(?:https?:\/\/\S+|\[AI 생성 이미지\])$/i;
const isTag = (word: string) => word.startsWith("#");
// "1. 첫째"의 번호나 날짜 뒤에서 나누지 않도록 숫자 뒤의 마침표만 뺀다.
const sentences = (line: string) => line.split(/(?<=[!?。]|[^\d\s]\.)\s+/);

/** 본문을 카드 글로 바꾼다. 문단마다 한 장이고 첫 문장이 큰 글이 된다. 주소나 해시태그만 있는 줄과 AI 이미지 표시는 뺀다. */
export function cardText(text: string, limit = 130) {
  const cards: string[][] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    const lines = paragraph.split("\n").map((line) => line.trim())
      .filter((line) => line && !skipped.test(line) && !line.split(/\s+/).every(isTag));
    let card: string[] | undefined;
    let length = 0;
    for (const line of lines)
      sentences(line).forEach((sentence, i) => {
        if (!card || (card.length > 1 && length + sentence.length > limit)) {
          cards.push(card = [sentence]);
          length = 0;
          return;
        }
        // 같은 줄에 있던 문장은 작은 글에서도 이어 쓴다.
        if (i && card.length > 1) card[card.length - 1] += " " + sentence;
        else card.push(sentence);
        length += sentence.length;
      });
  }
  return cards.map((card) => card.join("\n")).join("\n\n");
}

/** 빈 줄로 나뉜 묶음마다 첫 줄은 큰 글, 나머지는 작은 글이다. */
export function readCards(value: string): Card[] {
  return value.trim().split(/\n\s*\n/).filter((block) => block.trim()).map((block) => {
    const [title, ...body] = block.trim().split("\n").map((line) => line.trim());
    return { title, body: body.join("\n") };
  });
}

/** 카드에 적을 주소. 도메인만 있을 때만 끝의 / 를 빼고, 경로와 쿼리는 등록한 그대로 둔다. */
export const shownLink = (link: string) => link.replace(/^https?:\/\//i, "").replace(/^([^/?#]+)\/$/, "$1");
