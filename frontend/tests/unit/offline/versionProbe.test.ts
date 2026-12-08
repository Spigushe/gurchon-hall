import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MIN_PROBE_GAP_MS,
  MISMATCH_RETRY_MS,
  PROBE_INTERVAL_MS,
  probeOnce,
  startVersionProbe,
  type VersionProbeOptions,
} from "../../../src/offline/versionProbe";

let visibility: DocumentVisibilityState = "visible";
let online = true;

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
}

function makeOptions(overrides: Partial<VersionProbeOptions> = {}) {
  const options = {
    appVersion: "2.0.0",
    readServerVersion: vi.fn(async (): Promise<string | null> => "2.0.0"),
    checkForUpdate: vi.fn(async () => {}),
    isUpdateOffered: vi.fn(() => false),
    now: () => Date.now(),
    ...overrides,
  };
  return options;
}

/** Laisse les promesses du sondage en cours se résoudre. */
async function settle() {
  await vi.advanceTimersByTimeAsync(0);
}

let stops: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  online = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(console, "info").mockImplementation(() => {});
  stops = [];
});

afterEach(() => {
  for (const stop of stops) stop();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function start(options: VersionProbeOptions) {
  const stop = startVersionProbe(options);
  stops.push(stop);
  return stop;
}

describe("probeOnce", () => {
  it("versions égales : rien à revérifier", async () => {
    const options = makeOptions();
    expect(await probeOnce(options)).toBe(false);
    expect(options.checkForUpdate).not.toHaveBeenCalled();
  });

  it("serveur injoignable : rien à revérifier", async () => {
    const options = makeOptions({ readServerVersion: vi.fn(async () => null) });
    expect(await probeOnce(options)).toBe(false);
    expect(options.checkForUpdate).not.toHaveBeenCalled();
  });

  it("versions différentes : revérifie le service worker et le signale", async () => {
    const options = makeOptions({ appVersion: "1.2.2" });
    expect(await probeOnce(options)).toBe(true);
    expect(options.checkForUpdate).toHaveBeenCalledTimes(1);
    expect(console.info).toHaveBeenCalledWith("[pwa] version du serveur 2.0.0, coquille 1.2.2 : revérification");
  });

  it("une mise à jour déjà proposée : ne lit même pas la version", async () => {
    const options = makeOptions({ appVersion: "1.2.2", isUpdateOffered: vi.fn(() => true) });
    expect(await probeOnce(options)).toBe(false);
    expect(options.readServerVersion).not.toHaveBeenCalled();
    expect(options.checkForUpdate).not.toHaveBeenCalled();
  });

  it("une revérification en échec est journalisée, l'écart reste signalé", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const failure = new Error("réseau");
    const options = makeOptions({
      appVersion: "1.2.2",
      checkForUpdate: vi.fn(async () => {
        throw failure;
      }),
    });
    expect(await probeOnce(options)).toBe(true);
    expect(warn).toHaveBeenCalledWith("[pwa] revérification du service worker impossible", failure);
  });
});

describe("startVersionProbe", () => {
  it("sonde au démarrage, puis toutes les 5 minutes quand les versions s'accordent", async () => {
    const options = makeOptions();
    start(options);
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS - 1);
    expect(options.readServerVersion).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(options.readServerVersion).toHaveBeenCalledTimes(2);
  });

  it("chaque minute tant que les versions diffèrent, puis plus rien une fois la mise à jour proposée", async () => {
    let offered = false;
    const options = makeOptions({ appVersion: "1.2.2", isUpdateOffered: vi.fn(() => offered) });
    start(options);
    await settle();
    expect(options.checkForUpdate).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MISMATCH_RETRY_MS);
    expect(options.checkForUpdate).toHaveBeenCalledTimes(2);

    offered = true;
    await vi.advanceTimersByTimeAsync(MISMATCH_RETRY_MS);
    expect(options.readServerVersion).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS - 1);
    expect(options.readServerVersion).toHaveBeenCalledTimes(2);
  });

  it("aucun appel onglet masqué ou hors ligne", async () => {
    visibility = "hidden";
    const options = makeOptions({ appVersion: "1.2.2" });
    start(options);
    await settle();
    visibility = "visible";
    online = false;
    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS);
    expect(options.readServerVersion).not.toHaveBeenCalled();
  });

  it("sonde au retour sur l'onglet et au retour du réseau, au plus une fois par 30 secondes", async () => {
    const options = makeOptions();
    start(options);
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MIN_PROBE_GAP_MS);
    setVisibility("hidden");
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(1);
    setVisibility("visible");
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(MIN_PROBE_GAP_MS);
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(3);
  });

  it("arrêté, ne sonde plus et n'écoute plus", async () => {
    const options = makeOptions();
    const stop = start(options);
    await settle();
    stop();

    await vi.advanceTimersByTimeAsync(PROBE_INTERVAL_MS);
    setVisibility("visible");
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(options.readServerVersion).toHaveBeenCalledTimes(1);
  });
});
