import type { Illustration, Layer } from "./promo";

type Context = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const family = '"IBM Plex Sans KR", sans-serif';

function ink(background: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const x = parseInt(background.slice(i, i + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722 > 0.18 ? "#080b15" : "#ffffff";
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

function landscape(ctx: Context, color: string) {
  const sky = ctx.createLinearGradient(0, 0, 0, 540);
  sky.addColorStop(0, "#fff4db");
  sky.addColorStop(1, "#ffad82");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1080, 540);
  ctx.fillStyle = "#ff7341";
  ctx.beginPath();
  ctx.arc(745, 243, 172, 0, tau);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.38 + i * 0.15;
    ctx.beginPath();
    ctx.moveTo(0, 550);
    for (let x = 0; x <= 1080; x += 3) {
      ctx.lineTo(x, 210 + 67 * i + 76 * Math.sin(x / 212 + i * 1.07) + 20 * Math.cos(x / 97 + i));
    }
    ctx.lineTo(1080, 550);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = ink(color);
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 478 + i * 19);
    ctx.bezierCurveTo(420, 608 + i * 19, 585, 260 + i * 19, 1080, 436 + i * 19);
    ctx.stroke();
  }
}

function title(ctx: Context, headline: string) {
  const letters = new Intl.Segmenter("ko", { granularity: "grapheme" });
  for (let font = 112; font >= 46; font -= 3) {
    ctx.font = "600 " + font + "px " + family;
    const lines = [""];
    for (const word of headline.split(/\s+/)) {
      const last = lines.at(-1)!;
      if (last && ctx.measureText(last + " " + word).width <= 920) {
        lines[lines.length - 1] += " " + word;
        continue;
      }
      if (last) lines.push("");
      for (const { segment } of letters.segment(word)) {
        if (ctx.measureText(lines.at(-1) + segment).width > 920) lines.push("");
        lines[lines.length - 1] += segment;
      }
    }
    if (lines.length * font * 1.25 > 510) continue;
    lines.forEach((line, i) => ctx.fillText(line, 80, 469 + (i - (lines.length - 1) / 2) * font * 1.25));
    return;
  }
  throw new Error("headline");
}

export async function poster(input: { name: string; logo?: string; color: string; headline: string; art?: Illustration }) {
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
    if (!/^\/media\/[a-f0-9-]{36}$/.test(logo)) throw Error();
    const img = new Image();
    img.src = logo;
    await img.decode();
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
  if (art) {
    ctx.fillStyle = art.background;
    ctx.fillRect(0, 0, 1080, 540);
    art.layers.forEach((layer) => drawLayer(ctx, layer));
  } else landscape(ctx, color);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(Error()), "image/jpeg", 0.94,
  ));
}
