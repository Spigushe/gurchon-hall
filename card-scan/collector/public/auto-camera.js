// La caméra dans la page : un cadre de visée, et la photo part seule quand une
// carte y tient immobile.
import { byId, el } from "./dom.js";
import { cardPrint, createBurstMemory, createShutterGate, guideRect, looksLikeCard, measure, sharpnessOf, sideCoverages, toGray } from "./detect.js";

const ANALYSIS_SIDE = 320;
/** Le morceau lu en pleine résolution pour juger la netteté, en pixels de la vidéo. */
const DETAIL = { width: 480, height: 320 };
/** Sa hauteur dans le cadre : le texte de la carte, plus parlant que l'illustration. */
const TEXT_AT = 0.72;
/** De près, les bords de la carte sont flous et bombés : on zoome pour s'éloigner. */
const DEFAULT_ZOOM = 2;
const MIN_ZOOM = 1;
const MAX_ZOOM = 2.5;
/** D'une analyse à la suivante, calcul compris ; jamais moins de 30 ms de répit. */
const INTERVAL_MS = 90;
/** Le temps de voir l'éclair avant que la caméra ne ferme. */
const BLINK_MS = 300;
const HINTS = {
  frame: "Fit the card in the frame.",
  motion: "Too much movement…",
  focus: "Focusing…",
  hold: "Hold still…",
  remove: "Taken. Show the next card: put it on top, or remove this one.",
};

/** Le réglage gardé sur l'appareil ; un stockage refusé ne gêne pas la caméra. */
function remembered(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    // Navigation privée : rien n'est gardé.
  }
  return null;
}

/**
 * `onPhoto(blob, mode, zoom)` reçoit l'image entière, `auto` ou `shutter` ; `onError(message)`
 * si la caméra manque. En rafale, elle reste ouverte et ne reprend pas la carte
 * qu'elle vient de photographier.
 */
export function createAutoCamera({ onPhoto, onBusy, onError }) {
  const panel = byId("camera-panel");
  const video = byId("camera-video");
  const guide = byId("camera-guide");
  const frame = byId("camera-frame");
  const hint = byId("camera-hint");
  const burst = byId("burst");
  const close = byId("camera-cancel");
  const readout = byId("camera-readout");
  let memory = createBurstMemory();
  /** La miniature de la dernière image analysée. */
  let print = null;
  let shots = 0;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const detail = document.createElement("canvas");
  Object.assign(detail, DETAIL);
  const detailContext = detail.getContext("2d", { willReadFrequently: true });
  let stream = null;
  let timer;
  let gate;
  let previous = null;
  let session = 0;
  /** La photo est prise, la caméra va fermer : plus de visée ni de second déclenchement. */
  let closing = false;
  const flash = byId("camera-flash");

  function blink() {
    flash.classList.remove("blink");
    // Sans ce recalcul, deux prises rapprochées ne relancent pas l'animation.
    void flash.offsetWidth;
    flash.classList.add("blink");
  }
  const zoom = byId("camera-zoom");
  const lens = byId("camera-lens");

  const videoTrack = () => stream?.getVideoTracks()[0];
  // Un réglage refusé laisse la caméra telle quelle.
  const adjust = (setting) => videoTrack()?.applyConstraints({ advanced: [setting] }).catch(() => {});

  function setZoom(value) {
    byId("camera-zoom-value").textContent = `${Number(value).toFixed(1)}×`;
    return adjust({ zoom: Number(value) });
  }

  /** La mise au point continue, et le zoom si l'appareil en a un. */
  async function tune() {
    const can = videoTrack()?.getCapabilities?.() ?? {};
    if (can.focusMode?.includes("continuous")) await adjust({ focusMode: "continuous" });
    byId("camera-zoom-field").hidden = !can.zoom;
    if (!can.zoom) return;
    const min = Math.max(can.zoom.min, MIN_ZOOM);
    const max = Math.min(can.zoom.max, MAX_ZOOM);
    zoom.min = String(min);
    zoom.max = String(max);
    zoom.step = String(can.zoom.step || 0.1);
    zoom.value = String(Math.min(Math.max(Number(remembered("zoom")) || DEFAULT_ZOOM, min), max));
    await setZoom(zoom.value);
  }

  /** Les objectifs de dos, quand le navigateur en montre plusieurs. */
  async function listLenses() {
    const devices = (await navigator.mediaDevices.enumerateDevices?.()) ?? [];
    const back = devices.filter((device) => device.kind === "videoinput" && !/front|avant/i.test(device.label));
    byId("camera-lens-field").hidden = back.length < 2;
    lens.replaceChildren(...back.map((device, i) => el("option", { value: device.deviceId }, device.label || `Camera ${i + 1}`)));
    lens.value = videoTrack()?.getSettings().deviceId ?? "";
  }

  /** L'objectif choisi la dernière fois, sinon celui de dos par défaut. */
  async function openCamera() {
    const size = { width: { ideal: 3840 }, height: { ideal: 2160 } };
    const open = (which) => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...which, ...size } });
    const chosen = remembered("lens");
    if (chosen) {
      try {
        return await open({ deviceId: { exact: chosen } });
      } catch {
        // Objectif disparu : on retombe sur le choix du navigateur.
      }
    }
    return open({ facingMode: { ideal: "environment" } });
  }

  function stop() {
    session += 1;
    clearTimeout(timer);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    video.srcObject = null;
    panel.hidden = true;
  }

  function shoot(mode) {
    if (!video.videoWidth || closing) return;
    // Lu avant que la caméra ne ferme ; nul si l'appareil n'a pas de zoom.
    const level = byId("camera-zoom-field").hidden ? null : Number(zoom.value);
    const full = document.createElement("canvas");
    full.width = video.videoWidth;
    full.height = video.videoHeight;
    full.getContext("2d").drawImage(video, 0, 0);
    blink();
    if (burst.checked) {
      if (print) memory.taken(print);
      gate = createShutterGate();
      shots += 1;
      close.textContent = `Done (${shots} taken)`;
      say("remove");
      navigator.vibrate?.(60);
    } else {
      closing = true;
      clearTimeout(timer);
      // L'image se fige sur la prise le temps de l'éclair.
      video.pause();
      const turn = session;
      setTimeout(() => turn === session && stop(), BLINK_MS);
      onBusy("Preparing the photo…");
    }
    full.toBlob((blob) => (blob ? onPhoto(blob, mode, level) : onError("Capture failed.")), "image/jpeg", 0.95);
  }

  // Réécrire le même texte le ferait relire à chaque image.
  function say(key) {
    if (hint.textContent !== HINTS[key]) hint.textContent = HINTS[key];
  }

  /** La visée : déclenche quand une carte pas encore prise tient immobile. */
  function aim(sample) {
    if (!memory.isNew(sample.found, print)) return say("remove");
    const { fire, waiting } = gate.push(sample);
    say(waiting);
    if (fire) shoot("auto");
  }

  /**
   * La trame réduite à la taille d'analyse. Réduite avant d'être relue : recopier
   * une image 4K en mémoire prend des centaines de millisecondes sur un téléphone.
   */
  async function grab(width, height) {
    let small = null;
    try {
      // En « low », le crénelage passe pour du mouvement et la photo ne part pas.
      small = await createImageBitmap(video, { resizeWidth: width, resizeHeight: height, resizeQuality: "medium" });
    } catch {
      // Navigateur sans redimensionnement : la vidéo se dessine directement.
    }
    context.drawImage(small ?? video, 0, 0, width, height);
    small?.close();
    return toGray(context.getImageData(0, 0, width, height).data);
  }

  /** La netteté du texte de la carte, lu sans réduction. */
  async function focusOf() {
    const rect = guideRect(video.videoWidth, video.videoHeight);
    const { width, height } = DETAIL;
    const x = Math.max(0, Math.round(rect.x + (rect.width - width) / 2));
    const y = Math.max(0, Math.round(rect.y + rect.height * TEXT_AT - height / 2));
    let part = null;
    try {
      part = await createImageBitmap(video, x, y, width, height);
    } catch {
      // Navigateur sans découpe : la vidéo se dessine directement.
    }
    if (part) detailContext.drawImage(part, 0, 0);
    else detailContext.drawImage(video, x, y, width, height, 0, 0, width, height);
    part?.close();
    return sharpnessOf(toGray(detailContext.getImageData(0, 0, width, height).data), width);
  }

  async function analyse() {
    const started = performance.now();
    const turn = session;
    const { videoWidth, videoHeight } = video;
    if (videoWidth) {
      const scale = ANALYSIS_SIDE / Math.max(videoWidth, videoHeight);
      const width = Math.round(videoWidth * scale);
      const height = Math.round(videoHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        previous = null;
        guide.setAttribute("viewBox", `0 0 ${width} ${height}`);
        for (const [name, value] of Object.entries(guideRect(width, height))) frame.setAttribute(name, String(value));
      }
      const gray = await grab(width, height);
      const focus = await focusOf();
      // Fermée, ou photo prise à la main, pendant l'attente.
      if (turn !== session || closing) return;
      const grabbed = performance.now() - started;
      const rect = guideRect(width, height);
      const coverages = sideCoverages(gray, width, height, rect);
      const found = looksLikeCard(coverages);
      print = cardPrint(gray, width, rect);
      const sample = { found, ...measure(gray, previous, width, rect), sharpness: focus };
      // Les chiffres bruts, pour régler les seuils sur un vrai téléphone.
      const sides = coverages.map((value) => Math.round(value * 100)).join(" ");
      const move = Number.isFinite(sample.motion) ? sample.motion.toFixed(1) : "-";
      readout.textContent = `sides ${sides} · move ${move} · sharp ${sample.sharpness.toFixed(1)} · ${videoWidth}x${videoHeight} · grab ${Math.round(grabbed)} ms · total ${Math.round(performance.now() - started)} ms`;
      previous = gray;
      frame.classList.toggle("found", found);
      aim(sample);
    }
    // Hors rafale, la prise de vue a fermé la caméra.
    if (!stream || closing) return;
    timer = setTimeout(analyse, Math.max(30, INTERVAL_MS - (performance.now() - started)));
  }

  async function start() {
    stop();
    const turn = session;
    if (!navigator.mediaDevices?.getUserMedia) return onError("The camera is not available here. Use “Take a photo”.");
    let opened;
    try {
      opened = await openCamera();
    } catch {
      return onError("The camera could not be opened. Check the permission, or use “Take a photo”.");
    }
    // Annulé pendant la demande d'autorisation.
    if (turn !== session) return opened.getTracks().forEach((track) => track.stop());
    stream = opened;
    gate = createShutterGate();
    previous = null;
    closing = false;
    flash.classList.remove("blink");
    memory = createBurstMemory();
    print = null;
    shots = 0;
    close.textContent = "Cancel";
    canvas.width = 0;
    video.srcObject = stream;
    panel.hidden = false;
    say("frame");
    await video.play().catch(() => {});
    panel.scrollIntoView({ block: "nearest" });
    if (turn !== session) return;
    await tune();
    await listLenses().catch(() => {});
    if (turn === session) analyse();
  }

  zoom.addEventListener("input", () => {
    remembered("zoom", zoom.value);
    setZoom(zoom.value);
  });
  lens.addEventListener("change", () => {
    remembered("lens", lens.value);
    // La rafale en cours continue avec l'autre objectif.
    start();
  });
  byId("camera-shoot").addEventListener("click", () => shoot("shutter"));
  byId("camera-cancel").addEventListener("click", stop);
  // La caméra ne reste pas allumée quand la page passe à l'arrière-plan.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });

  return { start, stop };
}
