// Prépare la photo à envoyer : un JPEG raisonnable part tel quel, le reste est
// converti par un canvas, redressé selon son orientation.

const MAX_BYTES = 9 * 1024 * 1024;
// Au-delà, certains téléphones refusent le canvas.
const MAX_PIXELS = 16_000_000;

async function isJpeg(file) {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  return head[0] === 0xff && head[1] === 0xd8;
}

function encode(bitmap, scale, quality) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Conversion impossible."))), "image/jpeg", quality);
  });
}

export async function prepareJpeg(file) {
  if (file.size <= MAX_BYTES && (await isJpeg(file))) return file.slice(0, file.size, "image/jpeg");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    let scale = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
    let blob = await encode(bitmap, scale, 0.95);
    while (blob.size > MAX_BYTES) {
      scale *= 0.85;
      blob = await encode(bitmap, scale, 0.92);
    }
    return blob;
  } finally {
    bitmap.close();
  }
}
