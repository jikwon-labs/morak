/** 화면 구조를 읽는 AI와 낭독기에만 알리는 글. 버튼의 설명(title)은 AI용 화면 구조에 나오지 않아서 따로 둔다. */
export function Hint({ text }: { text?: string | false }) {
  return text ? <span role="note" title={text} className="sr-only" /> : null;
}
/** 누를 수 없는 버튼 바로 앞에 둔다. 뒤에 두면 마지막 버튼의 아래 간격이 달라진다. */
export const blocked = (name: string, why?: string | false) => why && `${name} 사용 불가 · ${why}`.trim();
