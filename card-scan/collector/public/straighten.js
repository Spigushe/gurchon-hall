// Redressement d'une photo avant son envoi, confié à un worker.

const TIMEOUT_MS = 10_000;
const waiting = new Map();
let worker = null;
let lastId = 0;

function settle(id, result) {
  waiting.get(id)?.(result);
  waiting.delete(id);
}

function start() {
  const created = new Worker("/straighten-worker.js", { type: "module" });
  created.addEventListener("message", ({ data }) => settle(data.id, data.result));
  created.addEventListener("error", () => {
    for (const id of [...waiting.keys()]) settle(id, null);
    worker = null;
  });
  return created;
}

/**
 * La photo redressée et l'angle appliqué (degrés, sens horaire), ou nul si elle
 * est déjà droite, si la carte n'est pas trouvée ou si l'appareil ne sait pas.
 */
export function straighten(blob) {
  return new Promise((resolve) => {
    const id = ++lastId;
    waiting.set(id, resolve);
    setTimeout(() => settle(id, null), TIMEOUT_MS);
    try {
      worker ??= start();
      worker.postMessage({ id, blob });
    } catch {
      settle(id, null);
    }
  });
}
