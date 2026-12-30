/**
 * La carte seule, découpée dans la photo et remise à plat, à donner à lire à la
 * place de la photo : le titre ou le texte d'une carte qui dépasse dessous n'y
 * est plus. Fonctions pures.
 */
import { flatten, locateCard } from "./locateCard.ts";
import type { CardBox, GrayImage } from "./locateCard.ts";

/** Petit côté de l'image sur laquelle la carte se cherche. */
const LOCATE_SIDE = 360;
/** Largeur de la carte remise à plat, en pixels : au-delà, la lecture ralentit sans rien trouver de plus. */
const CARD_WIDTH = 1000;
/** Petit côté de la photo entière à lire : en pleine résolution, elle coûte le plus pour rien. */
const PHOTO_SIDE = 1200;
/** Marge autour des coins trouvés : la localisation n'est pas au pixel. */
const MARGIN = 1.04;
/** En dessous, les lignes trouvées ne disent pas assez sûrement que c'est une carte. */
const SURE_CARD = 0.6;

/** La photo réduite pour que son petit côté fasse `side`, chaque pixel moyennant sa case. */
export function shrink(image: GrayImage, side: number): GrayImage {
  const scale = Math.min(image.width, image.height) / side;
  if (scale <= 1) return image;
  const width = Math.round(image.width / scale);
  const height = Math.round(image.height / scale);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const top = Math.floor(y * scale);
    const bottom = Math.min(image.height, Math.floor((y + 1) * scale));
    for (let x = 0; x < width; x += 1) {
      const left = Math.floor(x * scale);
      const right = Math.min(image.width, Math.floor((x + 1) * scale));
      let sum = 0;
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) sum += image.data[row * image.width + column]!;
      }
      data[y * width + x] = Math.round(sum / ((bottom - top) * (right - left)));
    }
  }
  return { width, height, data };
}

/** La photo entière telle qu'il faut la donner à lire, réduite. */
export function photoImage(photo: GrayImage): GrayImage {
  return shrink(photo, PHOTO_SIDE);
}

/** Le rectangle trouvé sur la photo réduite, porté à l'échelle `k` de la photo et élargi. */
function enlarge(box: CardBox, k: number): CardBox {
  const corners = box.corners.map(({ x, y }) => ({ x: x * k, y: y * k }));
  const centre = {
    x: corners.reduce((sum, point) => sum + point.x, 0) / 4,
    y: corners.reduce((sum, point) => sum + point.y, 0) / 4,
  };
  return {
    ...box,
    x: box.x * k,
    y: box.y * k,
    width: box.width * k,
    height: box.height * k,
    corners: corners.map(({ x, y }) => ({
      x: centre.x + (x - centre.x) * MARGIN,
      y: centre.y + (y - centre.y) * MARGIN,
    })) as CardBox["corners"],
  };
}

/** La carte d'une photo en pleine résolution, ou nulle sans carte sûre. */
export function cardImage(photo: GrayImage): GrayImage | null {
  const small = shrink(photo, LOCATE_SIDE);
  const box = locateCard(small);
  if (!box || box.score < SURE_CARD) return null;
  return flatten(photo, enlarge(box, photo.width / small.width), CARD_WIDTH);
}

/** L'image en BMP gris 8 bits, que Tesseract lit sans encodeur ni canvas. */
export function toBmp({ width, height, data }: GrayImage): Uint8Array {
  const stride = (width + 3) & ~3;
  const offset = 14 + 40 + 256 * 4;
  const bytes = new Uint8Array(offset + stride * height);
  const view = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]);
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, offset, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  // Hauteur positive : les lignes vont de bas en haut.
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 8, true);
  view.setUint32(46, 256, true);
  for (let level = 0; level < 256; level += 1) bytes.set([level, level, level, 0], 54 + level * 4);
  for (let y = 0; y < height; y += 1) {
    bytes.set(data.subarray(y * width, (y + 1) * width), offset + (height - 1 - y) * stride);
  }
  return bytes;
}
