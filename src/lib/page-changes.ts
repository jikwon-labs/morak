import { factKinds, kinds } from "./product-facts";
import { notify, type Studio } from "./studio";

export type ServicePage = {
  url: string;
  at: string;
  lines: string[];
  watching: boolean;
  failed?: boolean;
  changes: { kind: typeof kinds[number]; before: string[]; after: string[] }[];
};

function group(lines: string[], kind: typeof kinds[number]) {
  return lines.filter((line) => factKinds(line).includes(kind));
}

function minus(left: string[], right: string[]) {
  const keys = new Set(right.map((line) => line.replace(/\s+/g, "")));
  return left.filter((line) => !keys.has(line.replace(/\s+/g, "")));
}

export function recordPage(s: Studio, url: string, lines: string[]) {
  if (!lines.length) return false;
  const last = s.servicePage?.url === url ? s.servicePage : undefined;
  const page: ServicePage = {
    url, at: new Date().toISOString(), lines, watching: last?.watching ?? false, changes: [],
  };
  if (last) {
    // 미확인 제안은 처음 바뀌기 전과 최신 값을 비교한다. 원래대로 돌아오면 제안도 거둔다.
    for (const kind of kinds) {
      const pending = last.changes.find((c) => c.kind === kind);
      const previous = group(last.lines, kind);
      const baseline = pending ? [...minus(previous, pending.after), ...pending.before] : previous;
      const current = group(lines, kind);
      const before = minus(baseline, current);
      const after = minus(current, baseline);
      if (before.length || after.length) page.changes.push({ kind, before, after });
    }
    if (page.changes.some((c) => {
      const prior = last.changes.find((p) => p.kind === c.kind);
      return !prior || minus(c.after, prior.after).length || minus(c.before, prior.before).length;
    })) {
      notify(s, "소재", "서비스 페이지에서 바뀐 내용을 확인해 보세요.", "materials", "service-page", page.at);
    }
  }
  if (!page.changes.length) s.notices = s.notices.filter((n) => n.id !== "service-page");
  s.servicePage = page;
  return true;
}
