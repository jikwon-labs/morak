"use client";
import { createContext, useContext, useId, useState, type ComponentProps, type ReactNode } from "react";
import type { Space } from "@/lib/db";
import type { Post, Provider } from "@/lib/studio";
import { firstLine } from "@/lib/calendar-notice";
import { primaryButton, quietButton } from "@/app/styles";
export type Props = Space & {
  connectError: boolean;
  projects: { name: string; id: string; image?: string; failed: number; waiting: number }[];
  worker: boolean;
  mail: boolean;
  videoReady: boolean;
  available: Provider[];
  view: string;
  member: string;
};
export type Fields = Record<string, string>;
export type Run = (op: string, data?: FormData | Fields, success?: (savedSource?: string) => void) => void;
export const SpaceContext = createContext<(Props & { run: Run; pending: boolean; excluding?: string; name: (id: string) => string }) | null>(
  null,
);
export function useSpace() {
  return useContext(SpaceContext)!;
}
export const panel = "rounded-xl border border-line bg-raised p-4 space-y-3";
export const field =
  "block w-full min-w-0 rounded-lg border border-line-strong bg-page px-3 py-2 text-base text-ink focus:border-focus outline-none sm:text-sm";
export const row = "flex flex-wrap items-center gap-2";
export const title = "text-xl font-semibold";
export const muted = "text-muted text-sm";
export const sub = "font-semibold text-ink";
export const postName = (p: Post) => [p.channel, p.date, p.time, firstLine(p.text)].join(" ");
/** 이름이 같은 항목이 여러 개일 때만 이름 뒤에 붙일 순번을 준다. */
export function twins<T extends { id: string }>(items: readonly T[], nameOf: (item: T) => string) {
  const names = items.map(nameOf);
  return (item: T) => {
    const name = nameOf(item);
    const same = items.filter((_, i) => names[i] === name);
    return same.length > 1 ? ` · 같은 이름 ${same.length}개 중 ${same.findIndex(({ id }) => id === item.id) + 1}번째` : "";
  };
}
export const working = "먼저 시작한 작업을 처리하고 있습니다.";

const CardId = createContext("");
/** 이름 있는 묶음. "삭제" 같은 버튼이 어느 항목의 것인지 화면을 읽는 도구가 알 수 있게 안쪽 버튼이 이 이름을 설명으로 쓴다. */
export function Card({ name, as: Tag = "article", className = panel, children }: {
  name: string;
  /** 카드가 아니라 한 줄이면 div 나 li 로 둔다. */
  as?: "article" | "section" | "div" | "li";
  className?: string;
  children: ReactNode;
}) {
  const outer = useContext(CardId);
  const id = useId();
  return (
    <CardId value={outer ? outer + " " + id : id}>
      <Tag id={id} role={Tag === "div" ? "group" : undefined} aria-label={name} className={className}>{children}</Tag>
    </CardId>
  );
}
/** 프로젝트 화면의 기본 버튼. why 는 지금 누를 수 없는 이유다. 이유가 있으면 막고, 마우스를 올리거나 도구로 읽을 때 알려 준다. */
export function Button({ why, primary, danger, className = "", ...props }: Omit<ComponentProps<"button">, "disabled"> & {
  why?: string | false;
  primary?: boolean;
  danger?: boolean;
}) {
  const card = useContext(CardId);
  return (
    <button
      type="button"
      {...props}
      disabled={!!why}
      title={why || undefined}
      aria-describedby={why ? undefined : card || undefined}
      className={`${primary ? primaryButton : quietButton + " disabled:opacity-50"} ${danger ? "text-danger" : ""} ${className}`}
    />
  );
}
/** 읽는 중에 새 항목이 들어와 순서가 밀렸을 때만 누를 수 있다. */
export function Newest({ list }: { list: { reordered: boolean; reset: () => void } }) {
  return <Button why={!list.reordered && "이미 최신순입니다."} onClick={list.reset}>최신순</Button>;
}
export function Action({
  op,
  data,
  children,
  primary,
  danger,
  why,
  done,
}: {
  op: string;
  data?: Fields;
  children?: ReactNode;
  primary?: boolean;
  danger?: boolean;
  why?: string | false;
  done?: () => void;
}) {
  const { run, pending } = useSpace();
  return (
    <Button primary={primary} danger={danger} why={why || (pending && working)} onClick={() => run(op, data, done)}>
      {children ?? op}
    </Button>
  );
}
export function Form({
  op,
  children,
  button = "저장",
  data = {},
  done,
  reset = false,
  danger = false,
  secondary,
  source,
  busy = false,
  before,
}: {
  op: string;
  children?: ReactNode;
  button?: string;
  data?: Fields;
  done?: () => void;
  reset?: boolean;
  danger?: boolean;
  secondary?: ReactNode;
  source?: string;
  busy?: boolean;
  before?: () => void;
}) {
  const { run, pending } = useSpace();
  const [original, setOriginal] = useState(source);
  const changed = original !== source;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed || busy || pending) return;
        const el = e.currentTarget;
        const fd = new FormData(el);
        for (const [k, v] of Object.entries(data)) fd.set(k, v);
        before?.();
        run(op, fd, (savedSource) => {
          if (savedSource !== undefined) setOriginal(savedSource);
          if (reset) el.reset();
          done?.();
        });
      }}
    >
      {children}
      {source !== undefined && (
        <p role={changed ? "alert" : undefined} className={`fixed inset-x-4 bottom-32 z-40 mx-auto max-w-lg rounded-lg border border-line-strong bg-page p-3 shadow-box text-warn ${changed ? "" : "hidden"}`} aria-hidden={!changed}>
          편집하는 동안 내용이 바뀌었습니다. 입력한 내용을 복사해 둔 뒤 새로고침해 주세요.
        </p>
      )}
      <div className="flex items-center justify-end gap-3">
        {secondary}
        <Button type="submit" primary={!danger} danger={danger} why={changed ? "편집하는 동안 내용이 바뀌었습니다." : (pending || busy) && working}>
          {button}
        </Button>
      </div>
    </form>
  );
}
/** path는 주소로 바꿔 복사하고, text는 그대로 복사한다. 복사하지 못하면 직접 고를 수 있게 내용을 보여 준다. */
export function Copy({ path = "", text, children = "링크 복사" }: { path?: string; text?: string; children?: string }) {
  const [result, set] = useState<{ value: string; copied: boolean }>();
  const current = result && (text === undefined || text === result.value) ? result : undefined;
  return (
    <>
      <Button
        onClick={async () => {
          const value = text ?? new URL(path, location.origin).href;
          try {
            await navigator.clipboard.writeText(value);
            set({ value, copied: true });
          } catch {
            set({ value, copied: false });
          }
        }}
      >
        {current?.copied ? "복사됨" : children}
      </Button>
      <span role="status" className="sr-only">{current?.copied && "복사한 내용 · " + current.value}</span>
      {current && !current.copied && (
        <label className="block basis-full">
          자동으로 복사하지 못했습니다. 아래 내용을 직접 복사해 주세요.
          <textarea readOnly rows={2} className={field} value={current.value} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </>
  );
}
