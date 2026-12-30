// Page de collecte : connexion, ajout d'une photo, avancement des bancs, photos envoyées.
import { call } from "./api.js";
import { createAutoCamera } from "./auto-camera.js";
import { announce, button, byId, el } from "./dom.js";
import { prepareJpeg } from "./image.js";
import { createLabelForm } from "./label-form.js";
import { openQueue } from "./queue.js";
import { straighten } from "./straighten.js";
import { matches } from "./filter.js";

let options = null;
let addForm = null;
let editForm = null;
let editing = null;
/**
 * La file des photos à étiqueter. La plus ancienne est à l'écran ; son id, fixé à
 * la prise, évite un doublon si l'envoi est retenté.
 */
let queue = null;
let shown = null;
/** Le redressement de la photo à l'écran : promesse de `{ blob, angle }`, ou de nul. */
let straightening = Promise.resolve(null);
/** Les photos affichées, avec le texte sur lequel on les cherche. */
let listed = [];
const STRAIGHTEN_STATUS = {
  searching: "Looking for the card…",
  straight: "Card already straight: photo will be sent as taken.",
  "not-found": "Card not found: photo will be sent as taken.",
  failed: "Straightening failed on this device: photo will be sent as taken.",
  timeout: "Straightening took too long: photo will be sent as taken.",
};

function showStraightenStatus(status) {
  const line = byId("straighten-status");
  line.textContent = STRAIGHTEN_STATUS[status] ?? "";
  line.hidden = !line.textContent;
}
const autoCamera = createAutoCamera({
  onPhoto: async (blob, mode, zoom) => {
    if (await usePhoto(blob, mode, zoom)) announce("");
  },
  onBusy: announce,
  onError: announce,
});

/** `crypto.randomUUID` manque hors https, sur un essai en réseau local. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Les compteurs, visibles sans connexion. Leur échec ne gêne pas l'entrée. */
async function showPublicProgress() {
  try {
    await loadBenches("public-benches");
    byId("public-progress").hidden = !byId("main").hidden;
  } catch {
    byId("public-progress").hidden = true;
  }
}

function showLogin() {
  autoCamera.stop();
  showPublicProgress();
  byId("login").hidden = false;
  byId("main").hidden = true;
  byId("logout").hidden = true;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
}

/** Une autre personne se connecte sur le même appareil : rien ne lui reste de la précédente. */
function forget() {
  queue = null;
  showNext();
  addForm.next(false);
  byId("photos").replaceChildren();
  open("add");
}

async function start() {
  const previous = options?.user.name;
  try {
    options = await call("/api/options");
  } catch (error) {
    if (error.status !== 401) announce(error.message);
    showLogin();
    return;
  }
  if (previous && previous !== options.user.name) forget();
  // Les formulaires se créent une fois : une session perdue ne vide rien.
  addForm ??= createLabelForm(byId("add-label"), options, "add");
  editForm ??= createLabelForm(byId("edit-label"), options, "edit");
  byId("login").hidden = true;
  byId("public-progress").hidden = true;
  byId("main").hidden = false;
  byId("logout").hidden = false;
  byId("logout").textContent = `Sign out (${options.user.name})`;
  queue ??= await openQueue(options.user.name);
  showNext();
}

/** Affiche la plus ancienne photo de la file, et combien il en reste. */
function showNext() {
  const next = queue?.items[0] ?? null;
  const preview = byId("preview");
  byId("queue").hidden = !next;
  byId("queue-count").textContent = next ? `${queue.items.length} to label, oldest first.` : "";
  if (next === shown) return;
  shown = next;
  preview.hidden = !next;
  showPreview(next?.blob);
  byId("straighten-field").hidden = true;
  byId("straighten").checked = true;
  showStraightenStatus(next ? "searching" : null);
  straightening = next ? straighten(next.blob) : Promise.resolve(null);
  straightening.then((result) => {
    // La photo a pu changer pendant le calcul.
    if (shown !== next || !result) return;
    showStraightenStatus(result.status);
    if (!result.blob) return;
    byId("straighten-label").textContent = `Straightened by ${result.angle}° (untick to send the photo as taken)`;
    byId("straighten-field").hidden = false;
    showPreview(byId("straighten").checked ? result.blob : next.blob);
  });
}

function showPreview(blob) {
  const preview = byId("preview");
  if (preview.src) URL.revokeObjectURL(preview.src);
  if (blob) preview.src = URL.createObjectURL(blob);
  else preview.removeAttribute("src");
}

async function usePhoto(file, capture, zoom) {
  try {
    const blob = await prepareJpeg(file);
    await queue.add({ id: newId(), blob, capture, zoom });
    showNext();
    return true;
  } catch {
    announce("This image can't be read here. Try a JPEG.");
    return false;
  }
}

async function choose(input) {
  const files = [...input.files];
  input.value = "";
  if (!files.length) return;
  announce("Preparing…");
  let failed = false;
  // Une à une : plusieurs grandes images à la fois saturent un téléphone.
  for (const file of files) failed = !(await usePhoto(file, input.id)) || failed;
  if (!failed) announce("");
}

/** Retire la photo de la file et prépare le formulaire pour la suivante. */
async function drop(id) {
  await queue.remove(id);
  showNext();
  addForm.next(byId("keep").checked);
}

async function save(event) {
  event.preventDefault();
  const label = addForm.value();
  const sent = shown;
  if (!sent) return announce("Take or choose a photo first.");
  if (!label) return announce("Choose the card.");
  byId("save").disabled = true;
  announce("Uploading…");
  try {
    const found = await straightening;
    const result = found?.blob && byId("straighten").checked ? found : null;
    const photo = await call(`/api/photos/${sent.id}`, {
      method: "PUT",
      body: result?.blob ?? sent.blob,
      headers: { "Content-Type": "image/jpeg", "X-Card-Label": encodeURIComponent(JSON.stringify(label)), "X-Capture": sent.capture, ...(sent.zoom ? { "X-Zoom": sent.zoom.toFixed(2) } : {}), ...(result ? { "X-Straightened": String(result.angle) } : {}) },
    });
    // La photo a pu être écartée pendant l'envoi.
    if (shown === sent) await drop(sent.id);
    announce(`Saved: ${photo.cardName}.`);
  } catch (error) {
    announce(error.message);
  } finally {
    byId("save").disabled = false;
  }
}

async function discard() {
  if (shown && confirm("Discard this photo? It hasn't been uploaded.")) await drop(shown.id);
}

async function loadBenches(list = "benches") {
  const benches = await call("/api/benches");
  byId(list).replaceChildren(
    ...benches.map((bench) => {
      const count = `${bench.count} / ${bench.target}`;
      const auto = bench.auto ? `, ${bench.auto} auto capture` : "";
      const extensions = bench.name === "set-extract" ? ` (${bench.extensions} different sets)` : "";
      return el(
        "li",
        {},
        el("p", {}, el("strong", {}, `${bench.label} (${bench.name})`), `: ${count}${extensions}${auto}`),
        el("progress", { max: String(bench.target), value: String(Math.min(bench.count, bench.target)), "aria-label": `${bench.label}: ${count}` }),
        el("p", { class: "hint" }, bench.description),
      );
    }),
  );
}

const CAPTURE_LABELS = {
  auto: "auto capture",
  shutter: "in-page camera",
  camera: "phone camera",
  gallery: "from gallery",
};

const labelOf = (list, code) => list.find((entry) => entry.code === code)?.label ?? code;

function photoSummary(photo) {
  const printing = photo.card?.printings.find((p) => p.setCode === photo.setCode);
  return [
    printing?.setName ?? "unknown set",
    photo.language ? labelOf(options.languages, photo.language) : "unknown language",
    ...photo.conditions.map((code) => labelOf(options.conditions, code)),
    ...(photo.capture ? [CAPTURE_LABELS[photo.capture]] : []),
    ...(photo.zoom ? [`zoom ${photo.zoom}×`] : []),
    ...(photo.straightened ? [`straightened ${photo.straightened}°`] : []),
  ].join(" · ");
}

function photoOrigin(photo) {
  const date = new Date(photo.uploadedAt).toLocaleString("en-GB");
  return options.user.role === "admin" && photo.author ? `${date}, by ${photo.author}` : date;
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
  if (!confirm(`Delete the photo of “${photo.cardName}”? This can't be undone.`)) return;
  try {
    await call(`/api/photos/${photo.id}`, { method: "DELETE" });
    announce("Photo deleted.");
    await loadPhotos();
  } catch (error) {
    announce(error.message);
  }
}

/** Ce qu'on peut chercher d'une photo : ce que sa fiche affiche, plus le code et les noms traduits. */
function photoText(photo) {
  return [
    photo.cardName,
    ...Object.values(photo.card?.translatedNames ?? {}),
    photo.setCode ?? "",
    photoSummary(photo),
    photo.note ?? "",
    photoOrigin(photo),
  ].join(" ");
}

async function loadPhotos() {
  const photos = await call("/api/photos");
  // La recherche saisie reste après une correction ou une suppression.
  listed = photos.map((photo) => ({
    text: photoText(photo),
    item: el(
        "li",
        {},
        el("p", {}, el("strong", {}, photo.cardName)),
        el("p", {}, photoSummary(photo)),
        photo.note ? el("p", {}, photo.note) : null,
        el("p", { class: "hint" }, photoOrigin(photo)),
        el(
          "div",
          { class: "row" },
          button("View", () => view(photo)),
          button("Edit", () => edit(photo)),
          button("Delete", () => remove(photo)),
        ),
      ),
  }));
  byId("photos").replaceChildren(...listed.map(({ item }) => item));
  filterPhotos();
}

function filterPhotos() {
  const query = byId("photos-filter").value;
  let found = 0;
  for (const { text, item } of listed) {
    item.hidden = !matches(text, query);
    if (!item.hidden) found += 1;
  }
  const noun = listed.length === 1 ? "photo" : "photos";
  byId("photos-count").textContent = query.trim()
    ? `${found} of ${listed.length} ${noun} shown, newest first.`
    : `${listed.length} ${noun} uploaded, newest first.`;
}

const VIEWS = { add: async () => {}, benches: () => loadBenches(), photos: loadPhotos };

async function open(name) {
  announce("");
  autoCamera.stop();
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
    await call("/api/session", { method: "POST", json: { name: byId("name").value, password: byId("password").value } });
    byId("password").value = "";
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
    byId("edit-error").textContent = "Choose the card.";
    return;
  }
  try {
    await call(`/api/photos/${editing}`, { method: "PATCH", json: label });
    byId("edit").close();
    announce("Label updated.");
    await loadPhotos();
  } catch (error) {
    byId("edit-error").textContent = error.message;
  }
});

for (const tab of document.querySelectorAll("nav button")) tab.addEventListener("click", () => open(tab.dataset.view));
for (const [trigger, input] of [["take", "camera"], ["pick", "gallery"]]) {
  byId(trigger).addEventListener("click", () => {
    autoCamera.stop();
    byId(input).click();
  });
  byId(input).addEventListener("change", () => choose(byId(input)));
}
byId("auto").addEventListener("click", () => {
  announce("");
  autoCamera.start();
});
byId("add-form").addEventListener("submit", save);
byId("photos-filter").addEventListener("input", filterPhotos);
byId("discard").addEventListener("click", discard);
byId("straighten").addEventListener("change", async () => {
  const sent = shown;
  const result = await straightening;
  if (shown === sent && result?.blob) showPreview(byId("straighten").checked ? result.blob : sent.blob);
});
byId("edit-cancel").addEventListener("click", () => byId("edit").close());
byId("viewer-close").addEventListener("click", () => byId("viewer").close());
document.addEventListener("session-lost", () => {
  // Première visite : rien à perdre, start() ouvre la connexion sans message.
  // Sinon, l'appel en cours annonce la session expirée.
  if (options) showLogin();
});
window.addEventListener("beforeunload", (event) => {
  // Une file enregistrée sur l'appareil survit à la fermeture.
  if (queue && !queue.persistent && queue.items.length) event.preventDefault();
});

start();
