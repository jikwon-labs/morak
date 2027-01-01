/** 화면에서는 이어진 공백이 하나로 보이므로 공백 수만 다른 이름도 같은 이름이다. */
export const sameName = (a: string, b: string) => squash(a) === squash(b);
const squash = (name: string) => name.replace(/\s+/g, " ").trim();

/** 이름이 같은 항목이 여러 개일 때만 이름 뒤에 붙일 순번을 준다. */
export function twins<T extends { id: string }>(items: readonly T[], nameOf: (item: T) => string) {
  const names = items.map((item) => squash(nameOf(item)));
  return (item: T) => {
    const name = squash(nameOf(item));
    const same = items.filter((_, i) => names[i] === name);
    return same.length > 1 ? ` · 같은 이름 ${same.length}개 중 ${same.findIndex(({ id }) => id === item.id) + 1}번째` : "";
  };
}
