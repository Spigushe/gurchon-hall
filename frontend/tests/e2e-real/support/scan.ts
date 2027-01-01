import type { Page } from "@playwright/test";

/** A card drawn for the scan tests: close enough to a real one for the OCR to read it. */
export interface DrawnCard {
  title: string;
  lines: string[];
  copyright: string;
}

export const DRAWN = {
  operation: {
    title: "419 Operation",
    lines: [
      "+1 stealth action.",
      "Put this card in play. During your",
      "unlock phase, you may move 1 pool",
      "from your prey's pool to this card or",
      "move the pool on this card to your",
      "pool.",
    ],
    copyright: "© 2006 White Wolf Publishing, Inc.",
  },
  aura: {
    title: "Aura Absorption",
    lines: [
      "This vampire burns 1 blood to get",
      "+1 intercept.",
      "+1 intercept.",
      "+1 stealth.",
    ],
    copyright: "© 2009 White Wolf Publishing, Inc.",
  },
} satisfies Record<string, DrawnCard>;

/** In the page, a function that draws a card on a table, at the centre of a canvas, `tilt` in degrees. */
const DRAW = `(canvas, card, tilt = 0) => {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  context.fillStyle = "#d9d4c8";
  context.fillRect(0, 0, width, height);
  if (!card) return;
  const cardHeight = Math.min(height * 0.8, (width * 0.8 * 88) / 63);
  const cardWidth = (cardHeight * 63) / 88;
  const unit = cardWidth / 630;
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate((tilt * Math.PI) / 180);
  context.translate(-cardWidth / 2, -cardHeight / 2);
  context.scale(unit, unit);
  context.fillStyle = "#101010";
  context.fillRect(0, 0, 630, 880);
  context.fillStyle = "#e9e2d0";
  context.fillRect(28, 28, 574, 824);
  context.fillStyle = "#111111";
  context.font = "bold 40px serif";
  context.fillText(card.title, 60, 82);
  context.fillStyle = "#7b4a3a";
  context.fillRect(60, 110, 510, 380);
  // A pattern of its own for each card: the burst knows a card already taken by its picture.
  context.fillStyle = "#e0b080";
  for (let i = 0; i < card.title.length; i += 1) {
    const code = card.title.charCodeAt(i);
    context.fillRect(70 + ((code * 37 + i * 91) % 440), 120 + ((code * 53 + i * 67) % 320), 50, 40);
  }
  context.fillStyle = "#111111";
  context.font = "28px serif";
  card.lines.forEach((line, i) => context.fillText(line, 60, 545 + i * 38));
  context.font = "20px sans-serif";
  context.fillText(card.copyright, 60, 830);
  context.restore();
}`;

/** The JPEG photo of a drawn card. */
export async function drawnPhoto(
  page: Page,
  card: DrawnCard,
  tilt = 0,
): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const base64 = await page.evaluate(
    ([draw, drawn, angle]) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1500;
      canvas.height = 2000;
      (0, eval)(draw as string)(canvas, drawn, angle);
      return canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
    },
    [DRAW, card, tilt] as const,
  );
  return { name: `${card.title}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") };
}

/**
 * Replaces the camera with a filmed canvas, before the page opens. `showCard` changes the card
 * shown; null, the table is empty.
 */
export async function fakeCamera(page: Page): Promise<void> {
  await page.addInitScript((draw) => {
    const scene = { card: null as unknown };
    Object.assign(window, { __scene: scene });
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1440;
      const paint = (0, eval)(draw) as (canvas: HTMLCanvasElement, card: unknown) => void;
      paint(canvas, scene.card);
      window.setInterval(() => paint(canvas, scene.card), 40);
      return canvas.captureStream(25);
    };
  }, DRAW);
}

export async function showCard(page: Page, card: DrawnCard | null): Promise<void> {
  await page.evaluate((drawn) => {
    (window as unknown as { __scene: { card: unknown } }).__scene.card = drawn;
  }, card);
}
