// Les photos à étiqueter, gardées sur l'appareil (IndexedDB) jusqu'à leur envoi :
// recharger la page n'en perd aucune. Chaque compte a les siennes.

const DB = "card-photos";
const STORE = "queue";

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function openDatabase() {
  const request = indexedDB.open(DB, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
  return done(request);
}

/**
 * `items` est la file du compte, la plus ancienne d'abord. `persistent` passe à
 * faux si l'appareil refuse de stocker : la file ne tient alors qu'en mémoire.
 */
export async function openQueue(owner) {
  let db = null;
  let items = [];
  const store = (mode) => db.transaction(STORE, mode).objectStore(STORE);
  const queue = {
    get items() {
      return items;
    },
    persistent: true,
    async add(item) {
      const entry = { ...item, owner, takenAt: Date.now() };
      items = [...items, entry];
      try {
        await done(store("readwrite").add(entry));
      } catch {
        queue.persistent = false;
      }
    },
    async remove(id) {
      items = items.filter((item) => item.id !== id);
      try {
        await done(store("readwrite").delete(id));
      } catch {
        queue.persistent = false;
      }
    },
  };
  try {
    db = await openDatabase();
    const all = await done(store("readonly").getAll());
    items = all.filter((item) => item.owner === owner).sort((a, b) => a.takenAt - b.takenAt);
  } catch {
    queue.persistent = false;
  }
  return queue;
}
