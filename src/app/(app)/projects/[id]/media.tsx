"use client";
import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { PromoImage } from "./promo-image";
import { changeImages } from "@/lib/promo";
import { quietButton } from "@/app/styles";
import { maxImages, maxVideoBytes } from "@/lib/post-check";
import type { Content } from "@/lib/studio";
import { Button, Card, useSpace, row, field, muted } from "./shared";

async function jpeg(file: File) {
  if (file.size > 12000000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw Error();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject()), "image/jpeg", 0.89),
  );
}
export function Picture({ src, alt = "" }: { src: string; alt?: string }) {
  return (
    <Image
      src={src}
      unoptimized
      width={200}
      height={250}
      alt={alt || "첨부 이미지"}
      className="h-[250px] w-[200px] max-w-full rounded-lg object-contain object-left"
    />
  );
}
export function Media({
  image,
  children,
  onChange,
  onBusy,
  batch,
}: {
  batch?: { remaining: number; preview: (urls: string[]) => void; append: (images: string[]) => void };
  image: string;
  children?: ReactNode;
  onChange?: (value: string) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const { brand } = useSpace();
  const [status, set] = useState("");
  const [active, setActive] = useState<AbortController>();
  const [preview, setPreview] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => active?.abort(), [active]);
  async function upload(files: File[]) {
    if (batch && files.length > batch.remaining) {
      set("이미지는 20장까지 올릴 수 있습니다.");
      return;
    }
    if (active) return;
    const controller = new AbortController();
    setActive(controller);
    const pending = files.map((file) => URL.createObjectURL(file));
    if (batch) batch.preview(pending);
    else setPreview(pending[0]);
    onBusy?.(true);
    set("이미지 저장 중");
    try {
      const urls: string[] = [];
      for (const file of files) {
        const body = await jpeg(file);
        const res = await fetch("/media/" + brand.id, { method: "POST", body, signal: controller.signal });
        if (!res.ok) throw Error();
        const { url } = await res.json();
        if (controller.signal.aborted) return;
        urls.push(url);
      }
      if (batch) batch.append(urls);
      else onChange?.(urls[0]);
      set("");
    } catch {
      set("이미지를 저장하지 못했습니다. 12MB 이하의 JPG, PNG, WebP를 선택해 주세요.");
    } finally {
      setActive(undefined);
      if (batch) {
        batch.preview([]);
        for (const url of pending) URL.revokeObjectURL(url);
      } else setPreview("");
      onBusy?.(false);
    }
  }
  return (
    <div className="space-y-2">
      {image || (active && !batch) ? (
        <>
          <div className="relative h-[250px] w-[200px] max-w-full">
            {image ? <Picture src={image} /> : preview ? (
              <Image src={preview} alt="첨부 이미지" unoptimized width={200} height={250} className="h-full w-full rounded-lg object-contain object-left" />
            ) : <div className="h-full rounded-lg bg-hover" />}
            {active && <span role="status" className="absolute inset-x-0 bottom-0 rounded bg-page/90 p-2 text-center">{status}</span>}
          </div>
          <Button why={active && "이미지를 저장하고 있습니다."} onClick={() => onChange?.("")}>이미지 삭제</Button>
        </>
      ) : (
        <fieldset disabled={!!active} title={active && "이미지를 저장하고 있습니다."} className={row + " min-w-0"}>
          <label className={quietButton + " cursor-pointer gap-1.5"}>
            <ImagePlus aria-hidden className="size-4" />
            이미지 업로드
            <input
              type="file"
              className="sr-only"
              multiple={!!batch}
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length) upload(files);
                e.target.value = "";
              }}
            />
          </label>
          {children}
        </fieldset>
      )}
      {status && !active && <p role="status">{status}</p>}
    </div>
  );
}

export function attachments(c: Content) {
  return c.images?.length ? c.images : c.image ? [{ image: c.image, alt: c.alt }] : [];
}

export function MediaPreview({ content }: { content: Content }) {
  if (content.video)
    return <video aria-label="첨부 동영상" className="max-h-96 w-full rounded-lg bg-black" src={"/video/" + content.video} controls playsInline preload="metadata" />;
  return (
    <div className="flex gap-2 overflow-x-auto">
      {attachments(content).map(({ image, alt }, index) => (
        <div key={index} className="shrink-0">
          <Picture src={image} alt={alt} />
        </div>
      ))}
    </div>
  );
}

export function PostMedia({ content, update, uploading, onBusy }: {
  content: Content;
  update: (patch: Partial<Content>) => void;
  uploading: boolean;
  onBusy: (value: boolean) => void;
}) {
  const images = attachments(content);
  const [pending, preview] = useState<string[]>([]);
  const displayed = [...images, ...pending.map((image) => ({ image, alt: "" }))];
  const { brand, version, videoReady } = useSpace();
  const [message, say] = useState("");
  const [active, setActive] = useState<AbortController>();
  useEffect(() => () => active?.abort(), [active]);
  function change(next: typeof images) {
    update(changeImages(content, next));
  }
  function move(index: number, step: number) {
    const next = [...images];
    const [item] = next.splice(index, 1);
    next.splice(index + step, 0, item);
    change(next);
  }
  async function upload(file: File) {
    if (file.type !== "video/mp4" || file.size > maxVideoBytes || !file.size) {
      say("50MB 이하의 MP4 파일을 선택해 주세요.");
      return;
    }
    const controller = new AbortController();
    setActive(controller);
    onBusy(true);
    say("동영상을 저장하고 있습니다.");
    const submit = (body: object) => fetch("/video/" + brand.id, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version, ...body }), signal: controller.signal,
    });
    try {
      const start = await submit({ step: "start", bytes: file.size });
      if (start.status === 503) return say("지금은 동영상을 올릴 수 없습니다. 이미지를 올려 주세요.");
      if (!start.ok) return say("프로젝트 권한과 변경 내용을 확인하고 다시 시도해 주세요.");
      const { video, url, key } = await start.json();
      const put = await fetch(url, {
        method: "PUT", body: file, headers: { apikey: key, "Content-Type": "video/mp4" },
        credentials: "omit", redirect: "error", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180000)]),
      });
      if (!put.ok) throw Error();
      say("동영상 형식과 길이를 확인하고 있습니다.");
      const finish = await submit({ step: "finish", video });
      if (finish.status === 422)
        return say("3~300초, 가로 1920px 이하, 23~60fps의 H.264 또는 HEVC MP4를 사용하세요. 편집 목록 없이 웹 스트리밍용으로 내보내 주세요.");
      if (!finish.ok) throw Error();
      if (controller.signal.aborted) return;
      update({ video, image: "", alt: "", images: undefined, ai: false });
      say("");
    } catch {
      say("동영상을 저장하지 못했습니다. 네트워크와 저장소 설정을 확인해 주세요.");
    } finally {
      setActive(undefined);
      onBusy(false);
    }
  }
  if (content.video)
    return (
      <div className="space-y-2">
        <MediaPreview content={content} />
        <Button onClick={() => update({ video: undefined })}>동영상 삭제</Button>
      </div>
    );
  return (
    <fieldset disabled={uploading} title={uploading ? "첨부 파일을 저장하고 있습니다." : undefined} className="min-w-0 space-y-3">
      {displayed.map(({ image, alt }, i) => (
        <Card as="div" key={image} name={i + 1 + "번째 이미지"} className="space-y-2">
          <div className="relative h-[250px] w-[200px] max-w-full">
            <Picture src={image} alt={alt} />
            {i >= images.length && <span role="status" className="absolute inset-x-0 bottom-0 rounded bg-page/90 p-2 text-center">이미지 저장 중</span>}
          </div>
          <input
            className={field} maxLength={500} placeholder="대체 텍스트" value={alt}
            aria-label={displayed.length === 1 ? "대체 텍스트" : (i + 1) + "번째 이미지 대체 텍스트"}
            onChange={(e) => change(images.map((item, j) => j === i ? { ...item, alt: e.target.value } : item))}
          />
          <div className={row}>
            {displayed.length > 1 && (
              <>
                <span className={muted}>{i + 1} / {displayed.length}</span>
                <Button why={!i && "맨 앞입니다."} onClick={() => move(i, -1)}>앞으로</Button>
                <Button why={i === images.length - 1 && "맨 뒤입니다."} onClick={() => move(i, 1)}>뒤로</Button>
              </>
            )}
            <Button onClick={() => change(images.filter((_, j) => i !== j))}>이미지 삭제</Button>
          </div>
        </Card>
      ))}
      {images.length < maxImages && (
        <Media image="" onBusy={onBusy}
          batch={{ preview, remaining: maxImages - images.length, append: (urls) => change([...images, ...urls.map(image => ({ image, alt: "" }))]) }}
        >
          <PromoImage text={content.text} remaining={maxImages - images.length} onBusy={onBusy} append={(items) => change([...images, ...items])} />
        </Media>
      )}
      {!displayed.length && videoReady && (
        <label className={quietButton + " cursor-pointer"}>
          {content.channel === "인스타그램" ? "릴스 업로드" : "동영상 업로드"}
          <input type="file" className="sr-only" accept="video/mp4" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }} />
        </label>
      )}
      <p className={muted}>이미지 최대 20장{!images.length && (videoReady ? " 또는 MP4 한 개(3~300초, 50MB 이하)" : " · 동영상과 릴스는 아직 올릴 수 없습니다.")}</p>
      {message && <p role="status">{message}</p>}
    </fieldset>
  );
}
