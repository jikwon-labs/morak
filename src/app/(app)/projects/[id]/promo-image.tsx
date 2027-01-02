"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { LayoutTemplate } from "lucide-react";
import { drawCards } from "@/lib/card-canvas";
import { cardText, readCards } from "@/lib/cards";
import type { Illustration } from "@/lib/promo";
import { poster } from "@/lib/promo-canvas";
import { designPromo } from "./promo-actions";
import { Button, field, muted, row, useSpace } from "./shared";

type Shot = { url: string; blob: Blob; alt: string };
type Preview = { shots: Shot[]; source: string; generated: boolean };

export function PromoImage({ text, remaining, append, onBusy }: {
  text: string;
  remaining: number;
  append: (items: { image: string; alt: string; generated?: boolean }[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { brand, s, version, ai } = useSpace();
  const [open, setOpen] = useState(false);
  const [edited, edit] = useState<{ text: string; value: string }>();
  // 직접 고친 글은 본문이 바뀌어도 그대로 둔다.
  const value = edited?.value ?? cardText(text);
  const cards = readCards(value);
  const headline = cards[0]?.title ?? "";
  const [closing, setClosing] = useState(!!(brand.link_url || s.logo));
  const [addressed, setAddressed] = useState(true);
  const link = addressed && brand.link_url || undefined;
  const count = cards.length && cards.length + Number(closing);
  const [preview, setPreview] = useState<Preview>();
  // 일부만 저장하고 실패했을 때 다시 누르면 남은 장만 올린다.
  const uploaded = useRef(new WeakMap<Blob, string>());
  const [error, showError] = useState("");
  const [busy, setBusy] = useState("");
  const color = s.brandColor ?? "#5e6ad2";
  const [saved, remember] = useState<{ key: string; art: Illustration }>();
  const key = JSON.stringify([brand.id, brand.name, brand.mood, color, text]);
  const reuse = saved?.key === key ? saved.art : undefined;
  // AI 삽화는 본문을 보고 그리므로 본문이 바뀌면 다시 만들어야 한다.
  const source = (generated: boolean) => JSON.stringify([generated && key, brand.name, color, s.logo, link, value, closing]);
  const current = preview?.source === source(!!preview?.generated) ? preview : undefined;
  const empty = headline ? "" : "카드에 넣을 글을 입력해 주세요.";
  const crowded = count > remaining ? `지금은 ${remaining}장까지 넣을 수 있습니다. 카드를 ${count - remaining}장 줄여 주세요.` : "";
  const noArt = !text.trim() ? "AI 삽화는 본문에 맞춰 그립니다. 먼저 초안 본문을 입력하세요."
    : headline.length > 84 ? "AI 삽화로 만들려면 첫 줄을 84자 이하로 줄여 주세요." : "";
  const overflow = current && current.shots.length > remaining
    ? `지금은 ${remaining}장까지 첨부할 수 있습니다. 카드를 줄여 다시 만들거나 다른 이미지를 지워 주세요.` : "";
  useEffect(() => () => preview?.shots.forEach(({ url }) => URL.revokeObjectURL(url)), [preview]);

  async function create(mode: "basic" | "new" | "reuse") {
    if (empty || (mode === "basic" ? crowded : noArt) || busy) return;
    setBusy("이미지 만드는 중");
    onBusy(true);
    showError("");
    setPreview(undefined);
    try {
      let art = mode === "reuse" ? reuse : undefined;
      if (mode === "new") {
        const result = await designPromo(brand.id, version, text);
        if (!result.art) return showError(result.error);
        art = result.art;
        remember({ key, art });
      }
      const look = { name: brand.name, logo: s.logo, color };
      const blobs = art ? [await poster({ ...look, headline, art })]
        : await drawCards(cards, { ...look, link }, closing);
      setPreview({ source: source(!!art), generated: !!art, shots: blobs.map((blob, i) => ({
        blob, url: URL.createObjectURL(blob),
        alt: [brand.name, ...(art ? [headline] : cards[i] ? [cards[i].title, cards[i].body] : [link])]
          .filter(Boolean).join(" · ").replace(/\s+/g, " ").slice(0, 500),
      })) });
    } catch (e) {
      showError(!(e instanceof RangeError) ? "이미지를 만들지 못했습니다. 글과 프로젝트 로고를 확인해 주세요."
        : Number(e.message) <= cards.length ? e.message + "번째 카드의 글이 깁니다. 글을 줄이거나 빈 줄을 넣어 나눠 주세요."
          : link ? "서비스 이름이나 주소가 길어 마지막 장에 들어가지 않습니다. 주소나 마지막 장을 빼고 만들어 주세요."
            : "서비스 이름이 길어 마지막 장에 들어가지 않습니다. 마지막 장을 빼고 만들어 주세요.");
    } finally {
      setBusy("");
      onBusy(false);
    }
  }

  function start() {
    // 접어 둔 사이에 본문이 바뀌었으면 새 본문에서 다시 시작한다.
    if (edited?.text !== text) edit(undefined);
    setOpen(true);
  }

  function discard() {
    edit((now) => now && { ...now, text });
    setPreview(undefined);
    showError("");
    setOpen(false);
  }

  async function attach() {
    if (!current || overflow || busy) return;
    setBusy("첨부 중");
    onBusy(true);
    showError("");
    try {
      const done = await Promise.allSettled(current.shots.map(async ({ blob, alt }) => {
        let image = uploaded.current.get(blob);
        if (!image) {
          const response = await fetch("/media/" + brand.id, { method: "POST", body: blob });
          if (!response.ok) throw Error();
          image = (await response.json() as { url: string }).url;
          uploaded.current.set(blob, image);
        }
        return { image, alt, ...(current.generated && { generated: true }) };
      }));
      append(done.map((item) => {
        if (item.status === "rejected") throw item.reason;
        return item.value;
      }));
      discard();
    } catch {
      showError("이미지를 저장하지 못했습니다. 만든 이미지는 남아 있으니 다시 첨부해 주세요.");
    } finally {
      setBusy("");
      onBusy(false);
    }
  }

  return (
    <>
      <Button className="gap-1.5" aria-expanded={open} onClick={open ? discard : start}>
        <LayoutTemplate aria-hidden className="size-4" />
        카드 이미지 만들기
      </Button>
      {open && (
        <div className="w-full min-w-0 space-y-3 rounded-lg border border-line p-3">
          <label className="block text-sm">
            카드에 넣을 글
            <textarea className={field + " mt-1"} rows={8} value={value}
              onChange={(e) => edit({ text, value: e.target.value })} />
          </label>
          {empty && <p className={muted}>{empty}</p>}
          <p className={muted}>본문은 그대로 둡니다. 빈 줄을 넣으면 다음 장으로 넘어갑니다. 장마다 첫 줄은 크게, 나머지는 작게 들어갑니다.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={closing} onChange={(e) => setClosing(e.target.checked)} />
            마지막 장에 서비스 이름 넣기
          </label>
          {closing && brand.link_url && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={addressed} onChange={(e) => setAddressed(e.target.checked)} />
              주소도 넣기
            </label>
          )}
          {crowded && <p role="alert">{crowded}</p>}
          <div className={row}>
            <Button why={empty || crowded} onClick={() => create("basic")}>{count ? "카드 " + count + "장 만들기" : "카드 만들기"}</Button>
            {reuse && <Button why={empty || noArt} onClick={() => create("reuse")}>같은 삽화로 다시 그리기 · 무료</Button>}
            {ai && <Button why={empty || noArt} onClick={() => create("new")}>{reuse ? "새 AI 삽화 만들기 · 1회" : "AI 삽화로 한 장 만들기 · 1회"}</Button>}
          </div>
          {ai && !empty && noArt && <p className={muted}>{noArt}</p>}
          <p className={muted}>{ai
            ? "카드는 AI 없이 만듭니다. AI 삽화는 본문과 브랜드 정보를 연결된 AI에 보내 그리며, 첨부하지 않아도 사용량에 포함됩니다."
            : "카드는 AI 없이 만듭니다. 프로젝트에 AI를 연결하면 본문에 맞춰 삽화도 만들 수 있습니다."}</p>
          {busy && <p role="status">{busy}</p>}
          {error && <p role="alert">{error}</p>}
          {preview && !current && <p className={muted}>글이 바뀌었습니다. 이미지를 다시 만들어 주세요.</p>}
          {current && (
            <>
              <div className="flex gap-2 overflow-x-auto" tabIndex={0} role="group" aria-label="카드 이미지 미리보기">
                {current.shots.map(({ url, alt }) => (
                  <Image key={url} src={url} alt={alt} unoptimized width={1080} height={1350} className="h-auto w-56 shrink-0 rounded-lg" />
                ))}
              </div>
              {current.generated && <p className={muted}>첨부하면 게시 전 검사에서 AI 생성 표시를 확인합니다.</p>}
              {overflow && <p role="alert">{overflow}</p>}
              <div className={row}>
                <Button primary why={overflow} onClick={attach}>{current.shots.length > 1 ? current.shots.length + "장 모두 첨부" : "이 이미지 첨부"}</Button>
                <Button onClick={discard}>버리기</Button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
