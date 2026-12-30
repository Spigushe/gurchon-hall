// La caméra dans la page : un cadre de visée, et la photo part seule quand une
// carte y tient immobile.
import { byId } from "./dom.js";
import { createShutterGate, guideRect, hasCard, measure, toGray } from "./detect.js";

const ANALYSIS_SIDE = 320;
const INTERVAL_MS = 120;
const HINTS = {
  frame: "Fit the card in the frame.",
  motion: "Too much movement…",
  focus: "Focusing…",
  hold: "Hold still…",
};

/** `onPhoto(blob, mode)` reçoit l'image entière, `auto` ou `shutter` ; `onError(message)` si la caméra manque. */
export function createAutoCamera({ onPhoto, onError }) {
  const panel = byId("camera-panel");
  const video = byId("camera-video");
  const guide = byId("camera-guide");
  const frame = byId("camera-frame");
  const hint = byId("camera-hint");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  let stream = null;
  let timer;
  let gate;
  let previous = null;
  let session = 0;

  function stop() {
    session += 1;
    clearTimeout(timer);
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    video.srcObject = null;
    panel.hidden = true;
  }

  function shoot(mode) {
    if (!video.videoWidth) return;
    const full = document.createElement("canvas");
    full.width = video.videoWidth;
    full.height = video.videoHeight;
    full.getContext("2d").drawImage(video, 0, 0);
    stop();
    full.toBlob((blob) => (blob ? onPhoto(blob, mode) : onError("Capture failed.")), "image/jpeg", 0.95);
  }

  function analyse() {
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
      context.drawImage(video, 0, 0, width, height);
      const gray = toGray(context.getImageData(0, 0, width, height).data);
      const rect = guideRect(width, height);
      const found = hasCard(gray, width, height, rect);
      const { fire, waiting } = gate.push({ found, ...measure(gray, previous, width, rect) });
      previous = gray;
      frame.classList.toggle("found", found);
      const text = HINTS[waiting];
      // Réécrire le même texte le ferait relire à chaque image.
      if (hint.textContent !== text) hint.textContent = text;
      if (fire) return shoot("auto");
    }
    timer = setTimeout(analyse, INTERVAL_MS);
  }

  async function start() {
    stop();
    const turn = session;
    if (!navigator.mediaDevices?.getUserMedia) return onError("The camera is not available here. Use “Take a photo”.");
    let opened;
    try {
      opened = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
      });
    } catch {
      return onError("The camera could not be opened. Check the permission, or use “Take a photo”.");
    }
    // Annulé pendant la demande d'autorisation.
    if (turn !== session) return opened.getTracks().forEach((track) => track.stop());
    stream = opened;
    gate = createShutterGate();
    previous = null;
    canvas.width = 0;
    video.srcObject = stream;
    panel.hidden = false;
    hint.textContent = HINTS.frame;
    await video.play().catch(() => {});
    panel.scrollIntoView({ block: "nearest" });
    if (turn === session) analyse();
  }

  byId("camera-shoot").addEventListener("click", () => shoot("shutter"));
  byId("camera-cancel").addEventListener("click", stop);
  // La caméra ne reste pas allumée quand la page passe à l'arrière-plan.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });

  return { start, stop };
}
