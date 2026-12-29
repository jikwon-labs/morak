import type { Channel } from "./post-check";
import type { MOODS } from "./project-input";

type Example = [source: string, text: string];
const notice = "매일 아침 9시에 알림을 보냈다. 사용자 두 명이 회의 중에 울린다고 했다. 알림 시간을 직접 고르게 바꿨다.";
const receipt = "영수증 사진을 찍으면 날짜와 금액을 읽어 표로 만든다. 표는 엑셀 파일로 받을 수 있다.";
const running = "달리기 기록을 지도에만 표시했다. 같은 길을 여러 번 달리면 선이 겹쳐 구분되지 않았다. 날짜별 목록을 따로 만들었다.";
const books = "동네 책방 모임을 예약하는 웹사이트다. 이름은 모임책상이다.";

// 하지 말라는 목록보다 잘 쓴 예시가 말투를 더 잘 옮긴다(docs/research/notes/ai_voice.md).
type Voice = { tone: string; threads: Example[]; instagram: Example[] };
const moods: Record<typeof MOODS[number], Voice> = {
  담백하게: {
    tone: "있었던 일과 바뀐 점을 '~했습니다', '~합니다'로 말합니다. 자료가 '~했어요'로 적혀 있어도 '~했습니다'로 바꿔 끝까지 맞춥니다.",
    threads: [
      [notice, "아침 9시 알림이 회의 중에 울린다는 말을 두 분께 들었습니다.\n\n이제 시간은 직접 고르면 됩니다."],
      [receipt, "영수증을 찍으면 날짜랑 금액이 표로 들어갑니다.\n엑셀로 내려받는 것도 됩니다."],
      [books, "모임책상은 동네 책방 모임을 예약하는 사이트입니다."],
    ],
    instagram: [[running, "같은 길을 여러 번 뛰어도 지도에는 선이 하나로 보였습니다.\n\n기록을 지도에만 그려서 선이 다 겹쳤습니다. 날짜별 목록을 따로 만들었습니다.\n\n#달리기기록 #러닝앱 #개발일지"]],
  },
  친근하게: {
    tone: "아는 사람에게 소식을 전하듯 '~했어요', '~돼요'로 말합니다.",
    threads: [
      [notice, "아침 9시 알림이 회의 중에 울린다고 두 분이 알려 주셨어요.\n\n이제 시간은 직접 고르면 돼요."],
      [receipt, "영수증을 찍으면 날짜랑 금액이 표로 들어가요.\n엑셀로도 받을 수 있고요."],
      [books, "모임책상은 동네 책방 모임을 예약하는 사이트예요."],
    ],
    instagram: [[running, "같은 길을 여러 번 뛰어도 지도에는 선이 하나로 보였어요.\n\n다 겹쳐서요. 그래서 날짜별 목록을 따로 만들었어요.\n\n#달리기기록 #러닝앱 #개발일지"]],
  },
  "재치 있게": {
    tone: "'~했어요'로 말하되 자료에 있는 상황을 짧게 끊거나 순서를 바꿔 재미를 냅니다. 재미를 내려고 결과나 감정, 뒷이야기를 보태지 않습니다.",
    threads: [
      [notice, "아침 9시 알림, 회의 중에 울린대요.\n그것도 두 분이나요.\n\n시간 고르는 칸을 만들었어요."],
      [receipt, "영수증은 찍기만 하세요.\n날짜랑 금액은 표가 받아 적어요."],
      [books, "책방 모임 자리, 모임책상에서 예약해요."],
    ],
    instagram: [[running, "분명 여러 번 뛰었는데 지도에는 한 번 뛴 사람처럼 나왔어요.\n\n선이 다 겹쳐서요. 날짜별 목록을 따로 만들었어요. 이제 뛴 만큼 나와요.\n\n#달리기기록 #러닝앱 #개발일지"]],
  },
  전문적으로: {
    tone: "조건과 동작을 정확한 말로 '~합니다'로 씁니다. 자료가 '~해요'로 적혀 있어도 '~합니다'로 바꿔 끝까지 맞춥니다.",
    threads: [
      [notice, "알림 시간을 사용자가 정할 수 있게 바꿨습니다.\n\n오전 9시 고정 알림이 회의 중에 울린다는 의견을 두 건 받았습니다."],
      [receipt, "영수증 사진에서 날짜와 금액을 읽어 표로 정리합니다.\n표는 엑셀 파일로 내려받을 수 있습니다."],
      [books, "모임책상은 동네 책방 모임 예약 사이트입니다."],
    ],
    instagram: [[running, "같은 경로를 여러 번 달리면 지도에서 기록이 구분되지 않았습니다.\n\n선이 겹치기 때문입니다. 날짜별 목록을 추가해 기록을 하나씩 확인할 수 있습니다.\n\n#달리기기록 #러닝앱 #개발일지"]],
  },
};
const casual: Omit<Voice, "instagram"> = {
  tone: "스레드 글은 팔로워에게 편하게 털어놓듯 '~했어', '~돼', '~거든' 같은 반말로 씁니다. 존댓말을 섞지 않고, 읽는 사람을 '너'라고 부르지 않습니다.",
  threads: [
    [notice, "아침 9시에 알림을 보냈는데 회의 중에 울린대.\n두 명이나 그랬어.\n\n이제 시간은 직접 고르면 돼."],
    [receipt, "영수증을 찍으면 날짜랑 금액이 표로 들어가.\n엑셀로도 받을 수 있어."],
    [books, "모임책상은 동네 책방 모임 예약하는 사이트야."],
  ],
};

/** 문장 중간에 낱말 하나만 남은 줄은 앞뒤 줄에 붙인다. 문장이 끝난 줄은 그대로 둔다. */
export const joinShortLines = (text: string) => text.split("\n").reduce<string[]>((lines, line) => {
  const last = lines.at(-1) ?? "";
  const single = (value: string) => !/\s/.test(value.trim());
  const joins = last.trim() && line.trim() && !/[.!?,:~…]$/.test(last.trim()) && !/^[#\-•]|^https?:/.test(line.trim()) && !/https?:\S+$/.test(last) && (single(last) || single(line));
  return joins ? [...lines.slice(0, -1), last.trimEnd() + " " + line.trim()] : [...lines, line];
}, []).join("\n");

/** 게시글을 쓰는 요청에만 붙인다. 조언이나 맞춤법 검사에는 쓰지 않는다. 한 번에 두 채널을 쓰면 채널마다 말투와 줄바꿈을 따로 알린다. */
export function voice(mood: string | null, used: Channel[], informal = false) {
  const base = moods[mood as keyof typeof moods] ?? { ...moods["친근하게"], tone: "자료에 쓰인 끝맺음을 따라 말합니다." };
  const threads = used.includes("스레드"), instagram = used.includes("인스타그램");
  const relaxed = threads && informal;
  const tone = [(!relaxed || instagram) && (relaxed ? "인스타그램 글: " : "") + base.tone, relaxed && casual.tone].filter(Boolean).join(" ");
  const examples = [
    ...(threads ? (relaxed ? casual : base).threads.map((e) => ["스레드", ...e]) : []),
    ...(instagram ? base.instagram.map((e) => ["인스타그램", ...e]) : []),
  ];
  return `
이 제품을 만든 사람이 자기 계정에 직접 올리는 글입니다. 소리 내어 읽었을 때 옆 사람에게 말하는 것처럼 들리게 씁니다. ${tone}

- 자료에서 가장 구체적인 것 하나를 골라 첫 문장에서 바로 말합니다. 기능 이름보다 눌렀을 때 생기는 일을 먼저 말합니다.
- 앞에서 나온 주어와 목적어는 생략합니다. 짧은 문장과 긴 문장을 섞습니다. 한 글 안에서 '습니다'와 '어요', 반말을 섞지 않습니다. 존댓말 글에서 묻거나 권하는 문장은 '~인가요?', '~세요'로 씁니다.
- 쉼표는 없으면 뜻이 헷갈리는 곳에만 씁니다.
- 문장마다 새로운 사실을 말합니다. 겪은 일은 일어난 순서대로 말합니다. 방금 한 말을 풀거나 뒤집어 다시 말하지 않고, 할 말이 끝난 문장에서 글을 끝냅니다. 자료가 한 문장이면 글도 한 문장입니다.
- 모든 내용은 자료에서 확인할 수 있어야 합니다. 누가 겪었는지, 지금 만드는 중인지, 어디서 볼 수 있는지도 자료에 적힌 대로만 씁니다.${threads ? `
- 스레드 글은 한 줄에 한 문장씩 쓰고, 이야기가 넘어가는 곳에서 한 줄을 비웁니다. 짧은 문장은 나누지 않습니다. 마흔 자가 넘는 문장만 '~는데', '~해서'처럼 말이 이어지는 자리에서 한 번 나눕니다.` : ""}

아래는 다른 제품으로 쓴 예시입니다. 말하는 방식과 줄을 나누는 방식만 배우고 내용과 문장은 가져오지 않습니다.
<examples>
${examples.map(([channel, source, text]) => `<example>\n채널: ${channel}\n자료: ${source}\n글:\n${text}\n</example>`).join("\n")}
</examples>`;
}
