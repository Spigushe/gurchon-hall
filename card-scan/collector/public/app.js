// Page de collecte : connexion, ajout d'une photo, avancement des bancs, photos envoyées.
import { call } from "./api.js";
import { createAutoCamera } from "./auto-camera.js";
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
const autoCamera = createAutoCamera({
  onPhoto: (blob, mode) => usePhoto(blob, mode),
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
  setPending(null);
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
  if (file) await usePhoto(file, input.id);
}

async function usePhoto(file, capture) {
  const turn = ++picked;
  byId("save").disabled = true;
  announce("Preparing the photo…");
  try {
    const blob = await prepareJpeg(file);
    if (turn !== picked) return;
    setPending({ id: newId(), blob, capture });
    announce("");
  } catch {
    if (turn === picked) announce("This image can't be read here. Try a JPEG.");
  } finally {
    if (turn === picked) byId("save").disabled = false;
  }
}

async function save(event) {
  event.preventDefault();
  const label = addForm.value();
  if (!pending) return announce("Take or choose a photo first.");
  if (!label) return announce("Choose the card.");
  const sent = pending;
  byId("save").disabled = true;
  announce("Uploading…");
  try {
    const photo = await call(`/api/photos/${sent.id}`, {
      method: "PUT",
      body: sent.blob,
      headers: { "Content-Type": "image/jpeg", "X-Card-Label": encodeURIComponent(JSON.stringify(label)), "X-Capture": sent.capture },
    });
    // Une autre photo a pu être choisie pendant l'envoi : elle reste.
    if (pending === sent) {
      setPending(null);
      addForm.next(byId("keep").checked);
    }
    announce(`Saved: ${photo.cardName}.`);
  } catch (error) {
    announce(error.message);
  } finally {
    byId("save").disabled = false;
  }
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

async function loadPhotos() {
  const photos = await call("/api/photos");
  byId("photos-count").textContent = `${photos.length} ${photos.length === 1 ? "photo" : "photos"} uploaded, newest first.`;
  byId("photos").replaceChildren(
    ...photos.map((photo) =>
      el(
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
    ),
  );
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
byId("edit-cancel").addEventListener("click", () => byId("edit").close());
byId("viewer-close").addEventListener("click", () => byId("viewer").close());
document.addEventListener("session-lost", () => {
  // Première visite : rien à perdre, start() ouvre la connexion sans message.
  // Sinon, l'appel en cours annonce la session expirée.
  if (options) showLogin();
});
window.addEventListener("beforeunload", (event) => {
  if (pending) event.preventDefault();
});

start();
