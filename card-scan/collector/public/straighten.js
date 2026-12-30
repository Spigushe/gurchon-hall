// Redressement d'une photo avant son envoi, confié à un worker.

// Une carte posée très de travers demande plusieurs recherches : on patiente.
const TIMEOUT_MS = 30_000;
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
    for (const id of [...waiting.keys()]) settle(id, { status: "failed" });
    worker = null;
  });
  return created;
}

/**
 * Ce qu'il est advenu de la photo : `turned` (avec `blob` redressé et `angle` en
 * degrés, sens horaire), `straight`, `not-found`, `failed` ou `timeout`.
 */
export function straighten(blob) {
  return new Promise((resolve) => {
    const id = ++lastId;
    waiting.set(id, resolve);
    setTimeout(() => settle(id, { status: "timeout" }), TIMEOUT_MS);
    try {
      worker ??= start();
      worker.postMessage({ id, blob });
    } catch {
      settle(id, { status: "failed" });
    }
  });
}
