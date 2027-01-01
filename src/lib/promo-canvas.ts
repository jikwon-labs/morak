import { wrapWords } from "./wrap";
import type { Illustration, Layer } from "./promo";

type Context = CanvasRenderingContext2D;
const tau = Math.PI * 2;
export const family = '"IBM Plex Sans KR", sans-serif';

function brightness(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const x = parseInt(color.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}
export function contrast(a: string, b: string) {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
export const ink = (background: string) => (brightness(background) > 0.18 ? "#080b15" : "#ffffff");
export const jpeg = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(
  (blob) => blob ? resolve(blob) : reject(Error()), "image/jpeg", 0.94,
));
export async function loadLogo(logo: string) {
  if (!/^\/media\/[a-f0-9-]{36}$/.test(logo)) throw Error();
  const img = new Image();
  img.src = logo;
  await img.decode();
  return img;
}

function drawLayer(ctx: Context, layer: Layer) {
  ctx.save();
  ctx.translate(layer.x * 10.8, layer.y * 5.4);
  ctx.rotate(layer.angle * tau / 360);
  ctx.scale(layer.width * 5.4, layer.height * 2.7);
  ctx.fillStyle = layer.color;
  ctx.beginPath();
  switch (layer.shape) {
    case "circle":
    case "ring":
      ctx.arc(0, 0, 1, 0, tau);
      if (layer.shape === "ring") {
        ctx.moveTo(0.65, 0);
        ctx.arc(0, 0, 0.65, 0, tau, true);
      }
      break;
    case "rect":
      ctx.rect(-1, -1, 2, 2);
      break;
    case "triangle":
      ctx.moveTo(0, -1);
      ctx.lineTo(1, 1);
      ctx.lineTo(-1, 1);
      break;
    case "star":
      for (let i = 0; i < 16; i++) {
        const r = i % 2 ? 0.35 : 1;
        ctx.lineTo(r * Math.cos(i * tau / 16), r * Math.sin(i * tau / 16));
      }
  }
  ctx.fill();
  ctx.restore();
}

function title(ctx: Context, headline: string) {
  for (let font = 112; font >= 46; font -= 3) {
    ctx.font = "600 " + font + "px " + family;
    const lines = wrapWords(headline, 920, (line) => ctx.measureText(line).width);
    if (lines.length * font * 1.25 > 510) continue;
    lines.forEach((line, i) => ctx.fillText(line, 80, 469 + (i - (lines.length - 1) / 2) * font * 1.25));
    return;
  }
  throw new Error("headline");
}

export async function poster(input: { name: string; logo?: string; color: string; headline: string; art: Illustration }) {
  const { name, logo, color, headline, art } = input;
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d")!;
  await document.fonts.load("600 112px " + family, name + headline);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1080, 1350);
  const foreground = ink(color);
  ctx.fillStyle = foreground;
  ctx.textBaseline = "middle";
  ctx.font = "600 45px " + family;
  ctx.fillText(name, logo ? 188 : 80, 119, logo ? 812 : 920);
  if (logo) {
    const img = await loadLogo(logo);
    const ratio = 82 / Math.max(img.naturalWidth, img.naturalHeight);
    const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
    ctx.drawImage(img, 121 - w / 2, 119 - h / 2, w, h);
  }
  ctx.globalAlpha = 0.45;
  ctx.fillRect(80, 198, 920, 2);
  ctx.globalAlpha = 1;
  title(ctx, headline);
  ctx.translate(0, 810);
  ctx.beginPath();
  ctx.rect(0, 0, 1080, 540);
  ctx.clip();
  ctx.fillStyle = art.background;
  ctx.fillRect(0, 0, 1080, 540);
  art.layers.forEach((layer) => drawLayer(ctx, layer));
  return jpeg(canvas);
}
