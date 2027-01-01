import type { Content } from "./studio";

export type Layer = {
  shape: "circle" | "rect" | "ring" | "star" | "triangle";
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  color: string;
};
export type Illustration = { background: string; layers: Layer[] };

type Attachment = NonNullable<Content["images"]>[number];
export function changeImages(c: Content, next: Attachment[]): Partial<Content> {
  const generated = next.some((item) => item.generated);
  const manual = c.ai && !c.images?.some((item) => item.generated || item.marked);
  const previous = new Set(c.images?.map((item) => item.image) ?? [c.image]);
  const images = manual ? next.map((item) => previous.has(item.image) ? { ...item, marked: true } : item) : next;
  return {
    image: images[0]?.image ?? "", alt: images[0]?.alt ?? "",
    images: images.length > 1 || generated ? images : undefined,
    ai: generated || images.some((item) => item.marked),
  };
}
