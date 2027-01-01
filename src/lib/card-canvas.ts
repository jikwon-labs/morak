// blueprint 템플릿의 배치와 크기, 색을 옮겼다.
// 원본: https://github.com/junghwaYang/instagram-card-news (MIT, docs/licenses/instagram-card-news.txt)
import { balanceWords } from "./wrap";
import { contrast, family, ink, jpeg, loadLogo } from "./promo-canvas";
import { shownLink, type Card } from "./cards";

type Context = CanvasRenderingContext2D;
type Block = { height: number; gap: number; draw: (top: number) => void };
const [width, height, side] = [1080, 1350, 72];
const paper = "#edf0f5", dark = "#1e2d3d", soft = "#5a6677";

function font(ctx: Context, size: number, weight: number) {
  ctx.font = weight + " " + size + "px " + family;
  ctx.letterSpacing = -size * 0.02 + "px";
}

/** 정한 높이에 들어갈 때까지 글자를 줄인다. 단어가 중간에서 끊기는 크기는 되도록 피한다. */
function fit(ctx: Context, text: string, o: { size: number; min: number; weight: number; leading: number; room: number; inset?: number }) {
  const room = width - (side + (o.inset ?? 0)) * 2;
  const measure = (line: string) => ctx.measureText(line).width;
  for (const whole of [true, false])
    for (let size = o.size; size >= o.min; size -= 2) {
      font(ctx, size, o.weight);
      if (whole && text.split(/\s+/).some((word) => measure(word) > room)) continue;
      const lines = text.split("\n").flatMap((line) => balanceWords(line, room, measure));
      const step = size * o.leading;
      if (lines.length * step <= o.room) return { size, lines, step, height: lines.length * step, widths: lines.map(measure) };
    }
  throw new RangeError("long");
}

function words(ctx: Context, text: string, color: string, gap: number, o: Parameters<typeof fit>[2] & { band?: [string, string] }): Block {
  const { size, lines, step, height, widths } = fit(ctx, text, o);
  return { height, gap, draw: (top) => lines.forEach((line, i) => {
    const y = top + (i + 0.5) * step;
    const marked = o.band && i === lines.length - 1;
    if (marked) {
      ctx.fillStyle = o.band![0];
      ctx.fillRect((width - widths[i]) / 2 - 24, y - size * 0.64, widths[i] + 48, size * 1.28);
    }
    font(ctx, size, o.weight);
    ctx.fillStyle = marked ? o.band![1] : color;
    ctx.fillText(line, width / 2, y);
  }) };
}

function stack(blocks: Block[], middle = height / 2) {
  let top = middle - blocks.reduce((sum, b, i) => sum + b.height + (i < blocks.length - 1 ? b.gap : 0), 0) / 2;
  for (const block of blocks) {
    block.draw(top);
    top += block.height + block.gap;
  }
}

function frame(ctx: Context, background: string, line: string) {
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = ctx.strokeStyle = line;
  if (background === paper) ctx.fillRect(0, 0, width, 6);
  ctx.lineWidth = 2;
  for (const i of [0, 1, 2]) {
    ctx.beginPath();
    ctx.arc(width - 55 - i * 24, 47, 6, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function footer(ctx: Context, name: string, color: string, logo?: HTMLImageElement) {
  const y = height - 72;
  let x = side;
  if (logo) {
    const ratio = 56 / Math.max(logo.naturalWidth, logo.naturalHeight);
    ctx.drawImage(logo, x, y - logo.naturalHeight * ratio / 2, logo.naturalWidth * ratio, logo.naturalHeight * ratio);
    x += logo.naturalWidth * ratio + 16;
  }
  ctx.textAlign = "left";
  font(ctx, 34, 600);
  ctx.fillStyle = color;
  ctx.fillText(name, x, y, width - side - 80 - x);
  ctx.textAlign = "center";
}

function chevron(ctx: Context, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.2;
  ctx.lineCap = ctx.lineJoin = "round";
  for (const x of [width - 102, width - 90]) {
    ctx.beginPath();
    ctx.moveTo(x, height - 80);
    ctx.lineTo(x + 8, height - 72);
    ctx.lineTo(x, height - 64);
    ctx.stroke();
  }
}

export type Brand = { name: string; color: string; logo?: string; link?: string };
/** 표지, 본문, 마무리를 차례로 그린다. 글이 들어가지 않으면 몇 번째 장인지 담아 RangeError 를 던진다. */
export async function drawCards(cards: Card[], { name, color, logo: file, link }: Brand, closing: boolean) {
  const address = shownLink(link ?? "");
  const sample = name + address + "0123456789" + cards.map((card) => card.title + card.body).join("");
  const [logo] = await Promise.all([file ? loadLogo(file) : undefined,
    ...[400, 600].map((weight) => document.fonts.load(weight + " 72px " + family, sample))]);
  // 글자에는 쓰지 않는 색이라, 바탕과 거의 구분되지 않을 때만 어두운 색으로 바꾼다.
  const accent = contrast(color, paper) >= 1.8 ? color : dark;
  const on = ink(color);
  const draw = async (page: number, paint: (ctx: Context) => void) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    try {
      paint(ctx);
    } catch (error) {
      throw error instanceof RangeError ? new RangeError(String(page)) : error;
    }
    return jpeg(canvas);
  };
  const images = cards.map(({ title, body }, i) => draw(i + 1, (ctx) => {
    if (!i) {
      frame(ctx, color, on);
      const blocks = [words(ctx, title, on, 44, { size: 108, min: 52, weight: 600, leading: 1.35, room: body ? 700 : 900, inset: 24, band: [on, color] })];
      if (body) blocks.push(words(ctx, body, on, 0, { size: 40, min: 32, weight: 400, leading: 1.6, room: 260 }));
      stack(blocks);
      footer(ctx, name, on, logo);
      if (cards.length > 1 || closing) chevron(ctx, on);
      return;
    }
    frame(ctx, paper, accent);
    const blocks: Block[] = [{ height: 72, gap: 40, draw: (top) => {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(width / 2, top + 36, 36, 0, Math.PI * 2);
      ctx.fill();
      font(ctx, 34, 600);
      ctx.fillStyle = ink(accent);
      ctx.fillText(String(i), width / 2, top + 37);
    } }, words(ctx, title, dark, 40, { size: body ? 76 : 88, min: 46, weight: 600, leading: 1.3, room: body ? 480 : 820 })];
    if (body) blocks.push({ height: 4, gap: 40, draw: (top) => {
      ctx.fillStyle = accent;
      ctx.fillRect(width / 2 - 28, top, 56, 4);
    } }, words(ctx, body, soft, 0, { size: 42, min: 32, weight: 400, leading: 1.7, room: 440 }));
    stack(blocks);
  }));
  if (closing) images.push(draw(cards.length + 1, (ctx) => {
    frame(ctx, paper, accent);
    const blocks = [words(ctx, name, dark, 52, { size: 96, min: 46, weight: 600, leading: 1.3, room: 500 })];
    if (logo) blocks.unshift({ height: 150, gap: 40, draw: (top) => {
      const ratio = 150 / Math.max(logo.naturalWidth, logo.naturalHeight);
      const [w, h] = [logo.naturalWidth * ratio, logo.naturalHeight * ratio];
      ctx.drawImage(logo, (width - w) / 2, top + (150 - h) / 2, w, h);
    } });
    if (address) {
      // 경로까지 있어야 맞는 페이지로 가므로 긴 주소도 자르지 않고 줄을 바꾼다.
      const style = { size: 42, min: 28, weight: 600, leading: 1.4, room: 480, inset: 60 };
      const { height: tall, widths } = fit(ctx, address, style);
      const label = words(ctx, address, ink(accent), 0, style);
      const w = Math.max(...widths) + 120;
      blocks.push({ height: tall + 40, gap: 0, draw: (top) => {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect((width - w) / 2, top, w, tall + 40, 48);
        ctx.fill();
        label.draw(top + 20);
      } });
    }
    stack(blocks);
  }));
  return Promise.all(images);
}
