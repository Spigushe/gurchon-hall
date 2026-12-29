import type { Page } from "@playwright/test";
import { expect, test } from "./support/backend";
import { expectCatalogDownloaded, expectSynced, openApp, readOutbox, syncStatus } from "./support/app";

/**
 * Lot 19, A7 et A9 : le rejeu de `tutorial.record` contre le vrai back, hors ligne
 * puis au retour du réseau. Aucun écran de tutoriel n'existe à cette étape : la
 * saisie est posée dans IndexedDB telle que `recordTutorial` la range (une ligne
 * du miroir `tutorialProgress` et l'opération en file, dans la même transaction),
 * ce que `tests/unit/offline/vtesLot19Tutorials.test.tsx` vérifie côté code. Le
 * reste est réel : le navigateur, le moteur de rejeu, `POST /sync`, la règle de
 * fusion du serveur et la relecture du miroir par `GET /moi/tutoriels`.
 */

const DISCOVER = "decouvrir-l-application";
const ADD_CARD = "ajouter-une-carte";

interface TutorialRead {
  tutorial_key: string;
  status: "dismissed" | "completed";
}

/** Range des issues de tutoriel comme `recordTutorial` : miroir et file, en une transaction. */
async function recordOffline(page: Page, records: Array<{ key: string; status: "dismissed" | "completed" }>) {
  await page.evaluate(
    (items) =>
      new Promise<void>((resolve, reject) => {
        indexedDB
          .databases()
          .then((entries) => {
            const name = entries
              .map((entry) => entry.name)
              .find((candidate): candidate is string => !!candidate && /^gurchon-hall-offline-u\d+$/.test(candidate));
            if (!name) return reject(new Error("base du compte absente"));
            const opening = indexedDB.open(name);
            opening.onerror = () => reject(opening.error);
            opening.onsuccess = () => {
              const db = opening.result;
              const tx = db.transaction(["outbox", "tutorialProgress"], "readwrite");
              const outbox = tx.objectStore("outbox");
              const mirror = tx.objectStore("tutorialProgress");
              const last = outbox.getAll();
              last.onsuccess = () => {
                let rank = Math.max(0, ...(last.result as Array<{ rank: number }>).map((row) => row.rank));
                for (const item of items) {
                  const now = new Date().toISOString();
                  const operation = {
                    type: "tutorial.record",
                    operation_id: crypto.randomUUID(),
                    recorded_at: now,
                    tutorial_key: item.key,
                    data: { status: item.status },
                  };
                  outbox.add({
                    operationId: operation.operation_id,
                    rank: ++rank,
                    type: operation.type,
                    state: "pending",
                    operation,
                    recordedAt: now,
                    attempts: 0,
                  });
                  mirror.put({ tutorialKey: item.key, status: item.status, createdAt: now, updatedAt: now });
                }
              };
              tx.oncomplete = () => {
                db.close();
                resolve();
              };
              tx.onerror = () => reject(tx.error);
            };
          })
          .catch(reject);
      }),
    records,
  );
}

/** Lignes du miroir `tutorialProgress` de la base du compte (lecture seule). */
async function readMirror(page: Page): Promise<Array<{ tutorialKey: string; status: string; updatedAt: string }>> {
  return page.evaluate(
    () =>
      new Promise<Array<{ tutorialKey: string; status: string; updatedAt: string }>>((resolve, reject) => {
        indexedDB
          .databases()
          .then((entries) => {
            const name = entries
              .map((entry) => entry.name)
              .find((candidate): candidate is string => !!candidate && /^gurchon-hall-offline-u\d+$/.test(candidate));
            if (!name) return resolve([]);
            const opening = indexedDB.open(name);
            opening.onerror = () => reject(opening.error);
            opening.onsuccess = () => {
              const db = opening.result;
              const all = db.transaction("tutorialProgress", "readonly").objectStore("tutorialProgress").getAll();
              all.onerror = () => reject(all.error);
              all.onsuccess = () => {
                db.close();
                resolve(all.result as Array<{ tutorialKey: string; status: string; updatedAt: string }>);
              };
            };
          })
          .catch(reject);
      }),
  );
}

test("issues de tutoriel saisies hors ligne : rejouées au retour du réseau, le terminé l'emporte sur le quitté tardif", async ({
  page,
  context,
  api,
}) => {
  await openApp(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);
  expect(await api.get<TutorialRead[]>("/moi/tutoriels")).toEqual([]);

  await context.setOffline(true);
  // « Terminé » d'abord, puis un « quitté » tardif sur la même clé : la fusion du serveur garde le plus avancé.
  await recordOffline(page, [
    { key: DISCOVER, status: "completed" },
    { key: DISCOVER, status: "dismissed" },
    { key: ADD_CARD, status: "dismissed" },
  ]);
  expect((await readOutbox(page)).map((row) => row.type)).toEqual([
    "tutorial.record",
    "tutorial.record",
    "tutorial.record",
  ]);
  expect(await api.get<TutorialRead[]>("/moi/tutoriels")).toEqual([]); // rien n'a encore atteint le serveur

  await context.setOffline(false);
  // Les lignes posées dans IndexedDB ne passent pas par l'annonce de la file : la barre de
  // synchronisation les ignore jusqu'au premier rejeu. On attend donc l'effet, pas la barre.
  const summary = async () => (await api.get<TutorialRead[]>("/moi/tutoriels")).map((item) => [item.tutorial_key, item.status]);
  // Côté serveur : une ligne par tutoriel, « terminé » conservé malgré le « quitté » rejoué après lui.
  await expect.poll(summary).toEqual([
    [ADD_CARD, "dismissed"],
    [DISCOVER, "completed"],
  ]);
  await expect.poll(() => readOutbox(page)).toEqual([]);
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  // Côté client : le miroir relu reprend ce que le serveur rend, sans régression.
  await expect
    .poll(async () => (await readMirror(page)).map((row) => [row.tutorialKey, row.status]).sort())
    .toEqual([
      [ADD_CARD, "dismissed"],
      [DISCOVER, "completed"],
    ]);
});

test("un « quitté » saisi sur un appareil qui ne sait pas que le tutoriel est terminé ne le défait pas", async ({
  page,
  context,
  api,
}) => {
  await openApp(page);
  await expectCatalogDownloaded(page);
  await expectSynced(page);

  // Un premier appareil a terminé le tutoriel ; celui-ci l'ignore (miroir vide) et le quitte hors ligne.
  await context.setOffline(true);
  await recordOffline(page, [{ key: DISCOVER, status: "completed" }]);
  await context.setOffline(false);
  const statuses = async () => (await api.get<TutorialRead[]>("/moi/tutoriels")).map((item) => item.status);
  await expect.poll(statuses).toEqual(["completed"]);
  await expect.poll(() => readOutbox(page)).toEqual([]);

  await context.setOffline(true);
  await recordOffline(page, [{ key: DISCOVER, status: "dismissed" }]);
  await context.setOffline(false);
  await expect.poll(() => readOutbox(page)).toEqual([]); // rejouée et tranchée : `applied` sans rien écrire
  await expectSynced(page);
  await expect(syncStatus(page)).toHaveAttribute("data-rejected", "0");

  expect(await statuses()).toEqual(["completed"]);
  await expect.poll(async () => (await readMirror(page)).map((row) => row.status)).toEqual(["completed"]);
});
