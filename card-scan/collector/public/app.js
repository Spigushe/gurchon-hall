// Page de collecte : connexion, ajout d'une photo, avancement des bancs, photos envoyées.
import { call } from "./api.js";
import { announce, button, byId, el } from "./dom.js";
import { prepareJpeg } from "./image.js";
import { createLabelForm } from "./label-form.js";

let options = null;
let addForm = null;
let editForm = null;
let editing = null;
/** La photo à envoyer. Son id est fixé au choix : un nouvel essai ne fait pas de doublon. */
let pending = null;
let picked = 0;

/** `crypto.randomUUID` manque hors https, sur un essai en réseau local. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function showLogin() {
  byId("login").hidden = false;
  byId("main").hidden = true;
  byId("logout").hidden = true;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
}

async function start() {
  try {
    options = await call("/api/options");
  } catch (error) {
    if (error.status !== 401) announce(error.message);
    showLogin();
    return;
  }
  // Les formulaires se créent une fois : une session perdue ne vide rien.
  addForm ??= createLabelForm(byId("add-label"), options, "add");
  editForm ??= createLabelForm(byId("edit-label"), options, "edit");
  byId("login").hidden = true;
  byId("main").hidden = false;
  byId("logout").hidden = false;
}

function setPending(next) {
  const preview = byId("preview");
  if (pending) URL.revokeObjectURL(preview.src);
  pending = next;
  preview.hidden = !next;
  if (next) preview.src = URL.createObjectURL(next.blob);
  else preview.removeAttribute("src");
}

async function choose(input) {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  const turn = ++picked;
  byId("save").disabled = true;
  announce("Préparation de la photo…");
  try {
    const blob = await prepareJpeg(file);
    if (turn !== picked) return;
    setPending({ id: newId(), blob });
    announce("");
  } catch {
    if (turn === picked) announce("Cette image ne peut pas être lue ici. Essayez en JPEG.");
  } finally {
    if (turn === picked) byId("save").disabled = false;
  }
}

async function save(event) {
  event.preventDefault();
  const label = addForm.value();
  if (!pending) return announce("Prenez ou choisissez d'abord une photo.");
  if (!label) return announce("Choisissez la carte.");
  const sent = pending;
  byId("save").disabled = true;
  announce("Envoi…");
  try {
    const photo = await call(`/api/photos/${sent.id}`, {
      method: "PUT",
      body: sent.blob,
      headers: { "Content-Type": "image/jpeg", "X-Card-Label": encodeURIComponent(JSON.stringify(label)) },
    });
    // Une autre photo a pu être choisie pendant l'envoi : elle reste.
    if (pending === sent) {
      setPending(null);
      addForm.next(byId("keep").checked);
    }
    announce(`Enregistrée : ${photo.cardName}.`);
  } catch (error) {
    announce(error.message);
  } finally {
    byId("save").disabled = false;
  }
}

async function loadBenches() {
  const benches = await call("/api/benches");
  byId("benches").replaceChildren(
    ...benches.map((bench) => {
      const count = `${bench.count} / ${bench.target}`;
      const extensions = bench.name === "set-extract" ? ` (${bench.extensions} extensions différentes)` : "";
      return el(
        "li",
        {},
        el("p", {}, el("strong", {}, `${bench.label} (${bench.name})`), ` : ${count}${extensions}`),
        el("progress", { max: String(bench.target), value: String(Math.min(bench.count, bench.target)), "aria-label": `${bench.label} : ${count}` }),
        el("p", { class: "hint" }, bench.description),
      );
    }),
  );
}

const labelOf = (list, code) => list.find((entry) => entry.code === code)?.label ?? code;

function photoSummary(photo) {
  const printing = photo.card?.printings.find((p) => p.setCode === photo.setCode);
  return [
    printing?.setName ?? "extension inconnue",
    photo.language ? labelOf(options.languages, photo.language) : "langue inconnue",
    ...photo.conditions.map((code) => labelOf(options.conditions, code)),
  ].join(" · ");
}

function view(photo) {
  const image = byId("viewer-image");
  image.src = `/api/photos/${photo.id}/image`;
  image.alt = photo.cardName;
  byId("viewer").showModal();
}

function edit(photo) {
  editing = photo.id;
  byId("edit-error").textContent = "";
  editForm.fill(photo, photo.card);
  byId("edit").showModal();
}

async function remove(photo) {
  if (!confirm(`Supprimer la photo de « ${photo.cardName} » ? C'est définitif.`)) return;
  try {
    await call(`/api/photos/${photo.id}`, { method: "DELETE" });
    announce("Photo supprimée.");
    await loadPhotos();
  } catch (error) {
    announce(error.message);
  }
}

async function loadPhotos() {
  const photos = await call("/api/photos");
  byId("photos-count").textContent = `${photos.length} photo(s) envoyée(s), la plus récente en tête.`;
  byId("photos").replaceChildren(
    ...photos.map((photo) =>
      el(
        "li",
        {},
        el("p", {}, el("strong", {}, photo.cardName)),
        el("p", {}, photoSummary(photo)),
        photo.note ? el("p", {}, photo.note) : null,
        el("p", { class: "hint" }, new Date(photo.uploadedAt).toLocaleString("fr-FR")),
        el(
          "div",
          { class: "row" },
          button("Voir", () => view(photo)),
          button("Corriger", () => edit(photo)),
          button("Supprimer", () => remove(photo)),
        ),
      ),
    ),
  );
}

const VIEWS = { add: async () => {}, benches: loadBenches, photos: loadPhotos };

async function open(name) {
  announce("");
  for (const tab of document.querySelectorAll("nav button")) {
    if (tab.dataset.view === name) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  for (const key of Object.keys(VIEWS)) byId(`view-${key}`).hidden = key !== name;
  try {
    await VIEWS[name]();
  } catch (error) {
    announce(error.message);
  }
}

byId("login").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await call("/api/session", { method: "POST", json: { code: byId("code").value } });
    byId("code").value = "";
    announce("");
    await start();
  } catch (error) {
    announce(error.message);
  }
});

byId("logout").addEventListener("click", async () => {
  try {
    await call("/api/session", { method: "DELETE" });
    showLogin();
  } catch (error) {
    announce(error.message);
  }
});

byId("edit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const label = editForm.value();
  if (!label) {
    byId("edit-error").textContent = "Choisissez la carte.";
    return;
  }
  try {
    await call(`/api/photos/${editing}`, { method: "PATCH", json: label });
    byId("edit").close();
    announce("Étiquette corrigée.");
    await loadPhotos();
  } catch (error) {
    byId("edit-error").textContent = error.message;
  }
});

for (const tab of document.querySelectorAll("nav button")) tab.addEventListener("click", () => open(tab.dataset.view));
for (const [trigger, input] of [["take", "camera"], ["pick", "gallery"]]) {
  byId(trigger).addEventListener("click", () => byId(input).click());
  byId(input).addEventListener("change", () => choose(byId(input)));
}
byId("add-form").addEventListener("submit", save);
byId("edit-cancel").addEventListener("click", () => byId("edit").close());
byId("viewer-close").addEventListener("click", () => byId("viewer").close());
document.addEventListener("session-lost", () => {
  showLogin();
  announce("Session expirée : saisissez à nouveau le code.");
});
window.addEventListener("beforeunload", (event) => {
  if (pending) event.preventDefault();
});

start();
