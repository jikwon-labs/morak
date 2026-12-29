#!/usr/bin/env node
// 브라우저 시험에서 Claude Code 대신 실행한다. 외부로 아무것도 보내지 않고 받은 개수만큼 정해진 글을 돌려준다.
import { readFileSync } from "node:fs";

const { items = [] } = JSON.parse(readFileSync(0, "utf8"));
const lines = ["기록을 날짜별로 볼 수 있게 했습니다.", "사진을 첨부하는 단추를 기록 화면 위로 옮겼습니다.", "글자 크기를 세 단계로 바꿀 수 있습니다."];
const texts = items.map((_, i) => lines[i % lines.length] + " 시험용 글 " + (i + 1) + "번입니다.");
setTimeout(() => console.log(JSON.stringify({
  type: "result", subtype: "success", is_error: false, stop_reason: "end_turn", result: JSON.stringify(texts),
  usage: { input_tokens: 10, output_tokens: 10 },
})), 300);
