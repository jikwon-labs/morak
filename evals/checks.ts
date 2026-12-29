import { checkPost, postLength, POST_LIMITS } from "../src/lib/post-check";
import { keepsFacts } from "../src/lib/rewrite-check";
import { sentences, type Brand } from "../src/lib/studio";
import type { Output } from "./cases";

// 어느 글에나 붙는 표현. 나오면 무조건 틀린 것은 아니라서 사람이 다시 본다.
const cliches = /여러분|지금 바로|놓치지 마세요|함께해요|혹시.{0,20}(?:있으신가요|계신가요)|경험해 보세요|특별한|완벽한|손쉽게|한눈에|새로운 차원|더 나은|고민이셨|공감되|하다 보면|잖아요|더라고요|거든요|번거롭|유용|적합합니다|바로바로|딱 맞|잡아 줍니다|편해[요집]/g;

/** 코드로 셀 수 있는 문제만 찾는다. 글의 재미나 자연스러움은 채점표로 따로 본다. */
export function inspect(outputs: Output[], b: Brand, banned: string) {
  const list: string[] = [];
  const first = outputs.map((o) => sentences(o.text.trim())[0]?.trim());
  if (new Set(first).size !== first.length) list.push("첫 문장이 겹침");
  outputs.forEach((o, i) => {
    const at = outputs.length > 1 ? i + 1 + "번 · " : "";
    for (const word of banned.split(/[,\n]/).map((w) => w.trim()).filter(Boolean)) if (o.text.includes(word)) list.push(at + "금지 표현 " + word);
    for (const [word] of o.text.matchAll(cliches)) list.push(at + "상투 표현 " + word);
    if (/\p{Extended_Pictographic}/u.test(o.text)) list.push(at + "이모지");
    if (/\*\*|^#{1,4} |^---/m.test(o.text)) list.push(at + "화면에 적용되지 않는 서식");
    if (/[SF]\d{2}/.test(o.text)) list.push(at + "내부 코드");
    if (!o.channel) return;
    if (postLength(o.channel, o.text) > POST_LIMITS[o.channel].length) list.push(at + "글자 수 초과");
    for (const { message } of checkPost(o.channel, o.text, true)) list.push(at + message);
    if (o.channel === "스레드") {
      const lines = o.text.split("\n").map((line) => line.trim()).filter(Boolean);
      const longest = Math.max(...lines.map((line) => line.length));
      if (longest > 50) list.push(at + "한 줄이 " + longest + "자");
    }
    // 묻는 말과 권하는 말은 '습니다' 글에도 자연스럽게 섞여서 세지 않는다.
    const spoken = o.text.replace(/#\S+|'[^']*'/g, "").replace(/[^.!?\n]*(?:\?|세요\.?)/g, "");
    const ends = [/니다(?=[.!?])/, /[요죠](?=[.!?])/, /(?:[했됐었았였겠]어|[해돼줘봐야래대]|거든)(?=[.!?])/].filter((end) => end.test(spoken));
    if (ends.length > 1) list.push(at + "끝맺음이 섞임");
    if (o.channel === "스레드" && /#\S/.test(o.text)) list.push(at + "스레드에 해시태그");
    if (!keepsFacts("", [o.source, b.name, b.features].join("\n"), o.text.replace(/#\S+/g, ""))) list.push(at + "원문에 없는 숫자, 금액, 링크");
  });
  return [...new Set(list)];
}
