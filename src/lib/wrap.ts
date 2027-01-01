const letters = new Intl.Segmenter("ko", { granularity: "grapheme" });

/** 단어 단위로 줄을 바꾼다. 한 줄에 들어가지 않는 긴 단어만 글자 단위로 나눈다. */
export function wrapWords(text: string, width: number, measure: (line: string) => number) {
  const lines = [""];
  for (const word of text.trim().split(/\s+/)) {
    const last = lines.at(-1)!;
    if (last && measure(last + " " + word) <= width) {
      lines[lines.length - 1] += " " + word;
      continue;
    }
    if (last) lines.push("");
    for (const { segment } of letters.segment(word)) {
      if (lines.at(-1) && measure(lines.at(-1) + segment) > width) lines.push("");
      lines[lines.length - 1] += segment;
    }
  }
  return lines;
}
/** 줄 수는 그대로 두고 폭을 좁혀, 마지막 줄에 단어 하나만 남지 않게 길이를 고르게 맞춘다. */
export function balanceWords(text: string, width: number, measure: (line: string) => number) {
  const lines = wrapWords(text, width, measure);
  if (lines.length < 2) return lines;
  const longest = Math.max(...text.trim().split(/\s+/).map(measure));
  let [low, high] = [Math.min(longest, width), width];
  while (high - low > 1) {
    const middle = (low + high) / 2;
    if (wrapWords(text, middle, measure).length > lines.length) low = middle;
    else high = middle;
  }
  return wrapWords(text, high, measure);
}
/** 정한 줄 수에 들어갈 때까지 글자 크기를 줄인다. */
export function fitWords(text: string, width: number, rows: number, size: number, measure: (line: string, size: number) => number) {
  let lines = wrapWords(text, width, (line) => measure(line, size));
  while (lines.length > rows && size > 40) {
    size -= 4;
    lines = wrapWords(text, width, (line) => measure(line, size));
  }
  return { size, lines };
}
