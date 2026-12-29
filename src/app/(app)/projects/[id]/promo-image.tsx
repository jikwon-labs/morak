"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { primaryButton, quietButton } from "@/app/styles";
import { promoHeadline, type Illustration } from "@/lib/promo";
import { poster } from "@/lib/promo-canvas";
import { designPromo } from "./promo-actions";
import { field, muted, row, useSpace } from "./shared";

type Preview = { url: string; blob: Blob; source: string; generated: boolean; alt: string };

export function PromoImage({ text, append, onBusy }: {
  text: string;
  append: (item: { image: string; alt: string; generated: boolean }) => void;
  onBusy: (busy: boolean) => void;
}) {
  const { brand, s, version, ai } = useSpace();
  const [open, setOpen] = useState(false);
  const [edited, edit] = useState<{ text: string; headline: string }>();
  const headline = edited?.text === text ? edited.headline : promoHeadline(text);
  const [preview, setPreview] = useState<Preview>();
  const [error, showError] = useState("");
  const [busy, setBusy] = useState("");
  const color = s.brandColor ?? "#5e6ad2";
  const [saved, remember] = useState<{ key: string; art: Illustration }>();
  const key = JSON.stringify([brand.id, brand.name, brand.mood, color, text]);
  const reuse = saved?.key === key ? saved.art : undefined;
  const source = JSON.stringify([key, s.logo, headline]);
  const current = preview?.source === source ? preview : undefined;
  const ready = !!text.trim() && !!headline.trim() && headline.length <= 84;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function create(mode: "basic" | "new" | "reuse") {
    if (!ready || busy) return;
    setBusy("시안 만드는 중");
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
      const blob = await poster({ name: brand.name, logo: s.logo, color, headline: headline.trim(), art });
      setPreview({ url: URL.createObjectURL(blob), blob, generated: !!art, source, alt: brand.name + " · " + headline.trim() });
    } catch {
      showError("시안을 만들지 못했습니다. 문구와 프로젝트 로고를 확인해 주세요.");
    } finally {
      setBusy("");
      onBusy(false);
    }
  }

  function close() {
    setPreview(undefined);
    showError("");
    setOpen(false);
  }

  async function attach() {
    if (!current || busy) return;
    setBusy("첨부 중");
    onBusy(true);
    showError("");
    try {
      const response = await fetch("/media/" + brand.id, { method: "POST", body: current.blob });
      if (!response.ok) throw Error();
      const { url } = await response.json();
      append({ image: url, alt: current.alt, generated: current.generated });
      close();
    } catch {
      showError("이미지를 저장하지 못했습니다. 시안은 남아 있으니 다시 첨부해 주세요.");
    } finally {
      setBusy("");
      onBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button className={quietButton} type="button" aria-expanded={open} onClick={() => open ? close() : setOpen(true)}>
        홍보 이미지 만들기
      </button>
      {open && (
        <div className="space-y-3 rounded-lg border border-line p-3">
          <label className="block text-sm">
            홍보 문구
            <input className={field + " mt-1"} value={headline} maxLength={84}
              onChange={(e) => edit({ text, headline: e.target.value })} />
          </label>
          {!text.trim() ? <p className={muted}>먼저 초안 본문을 입력하세요.</p> :
            headline.length > 84 && <p role="alert">홍보 문구를 84자 이하로 줄여 주세요.</p>}
          <p className={muted}>프로젝트 이름과 브랜드 색, 등록한 로고로 한 장을 만듭니다. 기본 디자인은 AI를 쓰지 않습니다.</p>
          <div className={row}>
            <button type="button" className={quietButton} disabled={!ready} onClick={() => create("basic")}>기본 시안 만들기</button>
            {reuse && <button type="button" className={quietButton} disabled={!ready} onClick={() => create("reuse")}>같은 삽화로 다시 그리기 · 무료</button>}
            {ai && <button type="button" className={quietButton} disabled={!ready} onClick={() => create("new")}>
              {reuse ? "새 AI 삽화 만들기 · 1회" : "AI로 시안 만들기 · 1회"}
            </button>}
          </div>
          <p className={muted}>{ai
            ? "AI 시안은 본문과 브랜드 정보를 연결된 AI에 보내 삽화를 그립니다. 첨부하지 않아도 사용량에 포함됩니다."
            : "프로젝트에 AI를 연결하면 본문에 맞춰 삽화도 만들 수 있습니다."}</p>
          {busy && <p role="status">{busy}</p>}
          {error && <p role="alert">{error}</p>}
          {preview && !current && <p className={muted}>본문이나 문구가 바뀌었습니다. 시안을 다시 만들어 주세요.</p>}
          {current && (
            <>
              <Image src={current.url} alt="홍보 이미지 미리보기" unoptimized width={1080} height={1350}
                className="w-full max-w-xs rounded-lg" />
              {current.generated && <p className={muted}>첨부하면 게시 전 검사에서 AI 생성 표시를 확인합니다.</p>}
              <div className={row}>
                <button type="button" className={primaryButton} onClick={attach}>이 이미지 첨부</button>
                <button type="button" className={quietButton} onClick={close}>시안 버리기</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
