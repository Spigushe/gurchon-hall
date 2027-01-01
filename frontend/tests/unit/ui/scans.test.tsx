import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guideRect } from "gurchon-card-scan";
import type { CardReader } from "../../../src/features/scan/scanClient";
import {
  SCAN_RETENTION_MS,
  addScan,
  listScans,
  readStock,
  saveReading,
  scansDbOf,
  type ScanReading,
} from "../../../src/offline/vtes";
import { renderApp, setOnline } from "./harness";

/**
 * Lot 22 (beta), the “Scans to review” screen: the reading engine and the camera are replaced; the
 * scans database, the queue and the collection are the real ones.
 */

// jsdom's `Blob` can neither be read nor copied into IndexedDB: Node's takes its place before Dexie
// loads, since Dexie remembers the types it can copy.
await vi.hoisted(async () => {
  globalThis.Blob = (await import("node:buffer")).Blob as unknown as typeof Blob;
});

const scan = vi.hoisted(() => ({
  open: vi.fn(),
  camera: {
    openCamera: vi.fn(),
    closeCamera: vi.fn(),
    createFrameGrabber: vi.fn(),
    importPhoto: vi.fn(),
    setZoom: vi.fn(),
    takePhoto: vi.fn(),
    tuneCamera: vi.fn(),
  },
}));
vi.mock("../../../src/features/scan/scanClient", () => ({ openCardReader: scan.open }));
vi.mock("../../../src/features/scan/camera", () => scan.camera);

const READING: ScanReading = { cardIds: [1, 2], cardSetId: 9, setSure: true, languageCode: "EN" };
const photo = () => new Blob(["photo"]);
/** An open camera, as the browser gives it; `track` can end by itself. */
function stream() {
  const track = new EventTarget();
  return { track, getTracks: () => [track] };
}
const REFUSED = new DOMException("no", "NotAllowedError");
/** What the browser says of the camera permission; it can change afterwards. */
function permission(state: PermissionState) {
  const status = Object.assign(new EventTarget(), { state });
  Object.defineProperty(navigator, "permissions", { configurable: true, value: { query: async () => status } });
  return (next: PermissionState) => {
    status.state = next;
    act(() => void status.dispatchEvent(new Event("change")));
  };
}
function hide(hidden: boolean) {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
  fireEvent(document, new Event("visibilitychange"));
}
/** An empty table: no card in the frame. */
const EMPTY_TABLE = { gray: new Uint8Array(240 * 320).fill(220), width: 240, height: 320, sharpness: 0 };
/** A dark card filling the frame, still and sharp. */
function cardFrame() {
  const gray = EMPTY_TABLE.gray.slice();
  const rect = guideRect(240, 320);
  for (let y = Math.round(rect.y); y < rect.y + rect.height; y += 1) {
    gray.fill(20, y * 240 + Math.round(rect.x), y * 240 + Math.round(rect.x + rect.width));
  }
  return { ...EMPTY_TABLE, gray, sharpness: 1000 };
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:photo");
  URL.revokeObjectURL = vi.fn();
  const read: CardReader["read"] = async () => ({ reading: READING });
  scan.open.mockResolvedValue({ read, close: () => {} });
  scan.camera.openCamera.mockImplementation(async () => stream());
  scan.camera.tuneCamera.mockResolvedValue(null);
  scan.camera.takePhoto.mockImplementation(async () => photo());
  scan.camera.importPhoto.mockImplementation(async (file: File) => {
    if (file.name === "casse.jpg") throw new Error("unreadable");
    return photo();
  });
  scan.camera.createFrameGrabber.mockReturnValue(async () => EMPTY_TABLE);
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "permissions");
});

const HASH = "#/collection?rangement=a-valider";

async function open(options: Parameters<typeof renderApp>[0] = {}) {
  const app = await renderApp({ online: false, hash: HASH, catalog: true, ...options });
  const db = scansDbOf(app.runtime.db.name);
  await screen.findByTestId("scans-view");
  const stock = () => readStock(app.runtime.db, {});
  const scans = () => listScans(app.runtime.db, db);
  return { ...app, db, scans, stock };
}

/** A scan already read, as the reading queue leaves it. */
async function seedRead(db: ReturnType<typeof scansDbOf>, reading: ScanReading | null = READING, takenAt = Date.now()) {
  await act(async () => {
    await saveReading(db, await addScan(db, photo(), undefined, takenAt), { reading });
  });
}

const importFiles = (...names: string[]) =>
  fireEvent.change(screen.getByTestId("scan-import"), { target: { files: names.map((name) => new File(["x"], name)) } });

describe("the entry in the Collection", () => {
  it("offers the scan, then says how many cards wait", async () => {
    const app = await renderApp({ online: false, hash: "#/collection", catalog: true });
    expect(await screen.findByTestId("scans-link")).toHaveTextContent("Scanner des cartesBêtaS");
    await seedRead(scansDbOf(app.runtime.db.name));
    await waitFor(() => expect(screen.getByTestId("scans-link")).toHaveTextContent("1 carte scannée à valider"));
    fireEvent.click(screen.getByTestId("stock-inventories-open"));
    await waitFor(() =>
      expect(screen.getByTestId("inventory-scans-row")).toHaveTextContent("Rangement fictif · 1 carte scannée"),
    );
    expect(screen.getByTestId("inventory-loans-row").nextElementSibling).toBe(screen.getByTestId("inventory-scans-row"));
    fireEvent.click(screen.getByTestId("inventory-scans-name"));
    expect(await screen.findByTestId("scans-view")).toBeInTheDocument();
    expect(window.location.hash).toBe(HASH);
  });
});

describe("the button", () => {
  it("the scan is the last button of the header, and S opens it", async () => {
    await renderApp({ online: false, hash: "#/collection", catalog: true });
    const link = await screen.findByTestId("scans-link");
    expect(link.previousElementSibling).toBe(screen.getByTestId("stock-add-desktop"));
    fireEvent.keyDown(document.body, { key: "s" });
    expect(await screen.findByTestId("scans-view")).toBeInTheDocument();
  });

  it("on a phone, a line under the title, without a key", async () => {
    vi.stubGlobal("innerWidth", 390);
    await renderApp({ online: false, hash: "#/collection", catalog: true });
    expect(await screen.findByTestId("scans-link")).not.toHaveAttribute("aria-keyshortcuts");
    vi.unstubAllGlobals();
  });

  it("G S still opens Sync, and only Sync", async () => {
    await renderApp({ online: false, hash: "#/collection", catalog: true });
    await screen.findByTestId("scans-link");
    const hashes: string[] = [];
    const note = () => hashes.push(window.location.hash);
    window.addEventListener("hashchange", note);
    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "s" });
    await waitFor(() => expect(hashes).toEqual(["#/synchronisation"]));
    window.removeEventListener("hashchange", note);
  });
});

describe("the list to review", () => {
  it("chosen photos are read; confirming adds the card and removes the scan", async () => {
    const { scans, stock } = await open();
    expect(await screen.findByTestId("scans-empty")).toBeInTheDocument();
    importFiles("a.jpg");
    const item = await screen.findByTestId("scan-item");
    await waitFor(() => expect(item).toHaveAttribute("data-status", "read"));
    expect(await within(item).findByTestId("scan-name")).toHaveTextContent("Élan vital");
    expect(within(item).getByTestId("scan-details")).toHaveTextContent(/^EN · /);
    expect(within(item).queryByTestId("scan-doubt")).toBeNull();
    expect(item).toHaveTextContent("Gardée encore 7 jours");
    expect(within(item).getByTestId("scan-photo")).toHaveAttribute("src", "blob:photo");
    fireEvent.click(within(item).getByTestId("scan-confirm"));
    await screen.findByTestId("scans-empty");
    expect(await scans()).toEqual([]);
    expect(await stock()).toEqual([
      expect.objectContaining({ cardId: 1, languageCode: "EN", cardSetId: 9, quantityOwned: 1 }),
    ]);
  });

  it("confirms straight into the storage chosen above the list", async () => {
    const { db, runtime } = await open();
    const { key } = await act(() =>
      runtime.actions.createInventory({ name: "Classeur", kind: "binder" }),
    );
    await seedRead(db);
    const storage = await screen.findByRole("combobox", { name: "Ranger les cartes validées dans" });
    await within(storage).findByRole("option", { name: "Classeur" });
    fireEvent.change(storage, { target: { value: key } });
    fireEvent.click(await screen.findByTestId("scan-confirm"));
    await screen.findByTestId("scans-empty");
    expect(await readStock(runtime.db, { inventory: key })).toEqual([expect.objectContaining({ cardId: 1, quantityOwned: 1 })]);
  });

  it("points out what is uncertain and the number of refused photos", async () => {
    const { db } = await open();
    importFiles("casse.jpg");
    expect(await screen.findByText("1 photo n'a pas pu être ajoutée.")).toBeInTheDocument();
    importFiles("casse.jpg", "casse.jpg");
    expect(await screen.findByText("2 photos n'ont pas pu être ajoutées.")).toBeInTheDocument();
    await seedRead(db, { ...READING, languageCode: null });
    expect(await screen.findByTestId("scan-doubt")).toHaveTextContent("À vérifier : la langue");
  });

  it("deleting a scan adds nothing", async () => {
    const { db, stock } = await open();
    await seedRead(db);
    fireEvent.click(await screen.findByTestId("scan-delete"));
    await screen.findByTestId("scans-empty");
    expect(await stock()).toEqual([]);
  });

  it("a confirmation that fails says so and keeps the scan", async () => {
    const { db, runtime, scans } = await open();
    await seedRead(db);
    vi.spyOn(runtime.actions, "confirmScan").mockRejectedValue(new Error("Storage full"));
    fireEvent.click(await screen.findByTestId("scan-confirm"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await scans()).toHaveLength(1);
  });

  it("engine unreachable: says so, keeps the photo, and resumes when the network returns", async () => {
    // Down until the network returns: the queue may try twice by itself, at its start then at the photo.
    scan.open.mockRejectedValue(new Error("offline"));
    const { scans } = await open();
    importFiles("a.jpg");
    const status = await screen.findByTestId("scan-queue-status");
    await waitFor(() => expect(screen.getByTestId("scan-queue-status")).toHaveAttribute("data-state", "unavailable"));
    expect(status).toBeDefined();
    expect(screen.getByTestId("scan-item")).toHaveTextContent("En attente de lecture…");
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    const tries = scan.open.mock.calls.length;
    fireEvent.click(retry);
    await waitFor(() => expect(scan.open.mock.calls.length).toBeGreaterThan(tries));
    await waitFor(() => expect(screen.getByTestId("scan-queue-status")).toHaveAttribute("data-state", "unavailable"));
    expect(screen.getByTestId("scan-item")).toHaveAttribute("data-status", "queued");
    scan.open.mockResolvedValue({ read: async () => ({ reading: READING }), close: () => {} });
    act(() => setOnline(true));
    await waitFor(() => expect(screen.getByTestId("scan-item")).toHaveAttribute("data-status", "read"));
    expect(await scans()).toHaveLength(1);
  });

  it("shows the reading in progress", async () => {
    let finish: (value: Awaited<ReturnType<CardReader["read"]>>) => void = () => {};
    scan.open.mockResolvedValue({ read: () => new Promise((resolve) => (finish = resolve)), close: () => {} });
    await open();
    importFiles("a.jpg", "b.jpg");
    await waitFor(() => expect(screen.getByTestId("scan-queue-status")).toHaveAttribute("data-state", "reading"));
    await waitFor(() =>
      expect(screen.getByTestId("scan-queue-status")).toHaveTextContent("Lecture en cours : 2 cartes restantes."),
    );
    act(() => finish({ reading: null }));
    await waitFor(() => expect(screen.getByTestId("scan-queue-status")).toHaveTextContent("1 carte restante."));
  });

  it("without a catalogue, offers to download it and leaves the photos waiting", async () => {
    await open({ catalog: false });
    importFiles("a.jpg");
    expect(await screen.findByTestId("scan-item")).toHaveAttribute("data-status", "queued");
    expect(scan.open).not.toHaveBeenCalled();
  });

  it("application open, a scan older than seven days goes within the hour", async () => {
    const timers = vi.spyOn(window, "setInterval");
    const { db } = await open();
    await seedRead(db, READING, Date.now() - SCAN_RETENTION_MS);
    const hourly = timers.mock.calls.find(([, delay]) => delay === 3_600_000)?.[0] as () => void;
    act(() => hourly());
    expect(await screen.findByTestId("scans-empty")).toBeInTheDocument();
  });
});

describe("the correction", () => {
  it("changes the card and the language, then removes the scan", async () => {
    const { db, stock } = await open();
    await seedRead(db);
    fireEvent.click(await screen.findByTestId("scan-correct"));
    const sheet = await screen.findByTestId("scan-correction");
    expect(within(sheet).getByTestId("scan-photo")).toBeInTheDocument();
    // By label: a search by role over the whole sheet takes too long on a busy machine.
    const proposed = await within(sheet).findByTestId("scan-candidates");
    fireEvent.click(within(sheet).getByLabelText("FR"));
    fireEvent.click(within(proposed).getByLabelText("Œuvre"));
    expect(within(sheet).getByTestId("scan-chosen")).toHaveTextContent("Carte : Œuvre");
    fireEvent.change(within(sheet).getByTestId("scan-card-set"), { target: { value: "9" } });
    fireEvent.click(within(sheet).getByTestId("scan-correction-save"));
    await screen.findByTestId("scans-empty");
    await waitFor(() => expect(screen.queryByTestId("scan-correction")).toBeNull());
    expect(await stock()).toEqual([expect.objectContaining({ cardId: 2, languageCode: "FR", quantityOwned: 1 })]);
  });

  it("opened before the reading, shows the proposed cards as soon as they arrive", async () => {
    let finish: (value: Awaited<ReturnType<CardReader["read"]>>) => void = () => {};
    scan.open.mockResolvedValue({ read: () => new Promise((resolve) => (finish = resolve)), close: () => {} });
    await open();
    importFiles("a.jpg");
    await waitFor(() => expect(screen.getByTestId("scan-queue-status")).toHaveAttribute("data-state", "reading"));
    fireEvent.click(await screen.findByTestId("scan-correct"));
    expect(await screen.findByTestId("scan-chosen")).toHaveTextContent("Aucune carte choisie");
    act(() => finish({ reading: READING }));
    expect(await screen.findByTestId("scan-candidates")).toBeInTheDocument();
    expect(screen.getByTestId("scan-chosen")).toHaveTextContent("Carte : Élan vital");
  });

  it("a card not recognised is chosen by hand; without a choice, nothing leaves", async () => {
    const { db, stock } = await open();
    await seedRead(db, null);
    expect(await screen.findByText("Carte non reconnue")).toBeInTheDocument();
    expect(screen.queryByTestId("scan-confirm")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choisir la carte" }));
    const sheet = await screen.findByTestId("scan-correction");
    const save = within(sheet).getByTestId("scan-correction-save");
    fireEvent.click(save);
    expect(await within(sheet).findByTestId("scan-correction-error")).toHaveTextContent("Choisissez une carte.");
    fireEvent.change(within(sheet).getByRole("searchbox"), { target: { value: "theo" } });
    fireEvent.click(await within(sheet).findByRole("button", { name: /Theo Bell/ }));
    expect(within(sheet).queryByTestId("scan-correction-error")).toBeNull();
    fireEvent.click(save);
    await screen.findByTestId("scans-empty");
    expect(await stock()).toEqual([expect.objectContaining({ cardId: 3, languageCode: "EN", quantityOwned: 1 })]);
  });
});

describe("may the person be contacted", () => {
  const account = { id: 1, email: "lea@example.org", username: "lea-v", role: "user" as const, scan_sharing: true };

  /** A scan kept by the study if corrected, its correction sheet open. */
  async function correcting(over: { scan_sharing?: boolean; kept?: boolean } = {}) {
    const { kept = true, ...sharing } = over;
    const app = await open({ account: { ...account, ...sharing } });
    await act(async () => {
      await app.db.scans.put({
        id: "a",
        takenAt: Date.now(),
        photo: photo(),
        status: "read",
        reading: null,
        shot: { capture: "auto" },
        sentAt: 1,
        keptIfCorrected: kept,
      });
    });
    fireEvent.click(await screen.findByTestId("scan-correct"));
    const sheet = await screen.findByTestId("scan-correction");
    fireEvent.change(within(sheet).getByRole("searchbox"), { target: { value: "theo" } });
    fireEvent.click(await within(sheet).findByRole("button", { name: /Theo Bell/ }));
    fireEvent.click(within(sheet).getByTestId("scan-correction-save"));
    const sent = async () =>
      (await app.runtime.outbox.list()).map(({ operation }) => (operation as { data: { contact?: boolean } }).data.contact);
    return { ...app, sent };
  }

  it.each([
    ["scan-contact-yes", true],
    ["scan-contact-no", false],
  ])("nothing read was right and the photo is kept: asks, then sends the answer (%s)", async (button, contact) => {
    const { sent } = await correcting();
    fireEvent.click(await screen.findByTestId(button));
    await screen.findByTestId("scans-empty");
    expect(await sent()).toEqual([contact]);
  });

  it("closing the question goes back to the correction, nothing sent", async () => {
    const { sent } = await correcting();
    await screen.findByTestId("scan-contact");
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("scan-contact")).toBeNull());
    expect(await sent()).toEqual([]);
  });

  it.each([{ kept: false }, { scan_sharing: false }])("asks nothing when the photo does not join the study (%o)", async (over) => {
    const { sent } = await correcting(over);
    await screen.findByTestId("scans-empty");
    expect(screen.queryByTestId("scan-contact")).toBeNull();
    expect(await sent()).toEqual([undefined]);
  });
});

describe("the camera", () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, value: 1080 });
  });

  it("guides, sets the zoom, takes a photo by hand and counts; Done turns the camera off", async () => {
    scan.camera.tuneCamera.mockResolvedValue({ min: 1, max: 2.5, step: 0.1, value: 2 });
    const { scans } = await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    const camera = await screen.findByTestId("scan-camera");
    const zoom = await within(camera).findByRole("slider", { name: "Zoom 2,0×" });
    fireEvent.change(zoom, { target: { value: "1.5" } });
    expect(scan.camera.setZoom).toHaveBeenCalledWith(expect.anything(), 1.5);
    await waitFor(() => expect(camera.querySelector("svg rect")).not.toBeNull());
    expect(within(camera).getByTestId("scan-camera-hint")).toHaveTextContent("Placez la carte dans le cadre.");
    expect(within(camera).getByTestId("scan-camera-done")).toHaveTextContent("Terminer");
    fireEvent.click(within(camera).getByTestId("scan-camera-shoot"));
    await waitFor(() => expect(within(camera).getByTestId("scan-camera-done")).toHaveTextContent("Terminer (1 carte)"));
    fireEvent.click(within(camera).getByTestId("scan-camera-done"));
    expect(scan.camera.closeCamera).toHaveBeenCalledOnce();
    expect(await scans()).toHaveLength(1);
  });

  it("burst: a photo being saved holds back neither the flash nor the next card", async () => {
    scan.camera.createFrameGrabber.mockReturnValue(async () => cardFrame());
    let saved: (photo: Blob) => void = () => {};
    scan.camera.takePhoto.mockReturnValue(new Promise((resolve) => (saved = resolve)));
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    const camera = await screen.findByTestId("scan-camera");
    await waitFor(() => expect(camera.querySelector(".scan-camera__flash")).not.toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(within(camera).getByTestId("scan-camera-hint")).toHaveTextContent("Posez la carte suivante"));
    expect(within(camera).getByTestId("scan-camera-done")).toHaveTextContent(/^Terminer$/);
    await act(async () => saved(photo()));
    await waitFor(() => expect(within(camera).getByTestId("scan-camera-done")).toHaveTextContent("Terminer (1 carte)"));
    expect(scan.camera.takePhoto).toHaveBeenCalledOnce();
  });

  it("camera refused: says so until the person closes, then the burst gives way to an explanation", async () => {
    const change = permission("prompt");
    let answer: (reason: Error) => void = () => {};
    scan.camera.openCamera.mockReturnValue(new Promise((_, reject) => (answer = reject)));
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    expect(await screen.findByTestId("scan-camera-hint")).toHaveTextContent("Autorisez-la si on vous le demande");
    // The question of the phone can hide the application: the message must still be there on return.
    hide(true);
    change("denied");
    await act(async () => answer(REFUSED));
    hide(false);
    const message = await screen.findByTestId("scan-camera-error");
    expect(message).toHaveAttribute("role", "alert");
    expect(message).toHaveTextContent("La caméra ne s'ouvre pas");
    expect(screen.queryByTestId("scan-camera-shoot")).toBeNull();
    fireEvent.click(screen.getByTestId("scan-camera-close"));
    expect(screen.queryByTestId("scan-camera")).toBeNull();
    expect(screen.queryByTestId("scan-start")).toBeNull();
    expect(screen.getByTestId("scan-camera-refused")).toHaveTextContent("autorisez la caméra");
    expect(screen.getByTestId("scan-import")).toBeInTheDocument();
    change("granted");
    expect(screen.getByTestId("scan-start")).toBeInTheDocument();
    expect(screen.queryByTestId("scan-camera-refused")).toBeNull();
  });

  it("camera already refused: no burst button from the start", async () => {
    permission("denied");
    await open();
    expect(await screen.findByTestId("scan-camera-refused")).toBeInTheDocument();
    expect(screen.queryByTestId("scan-start")).toBeNull();
  });

  it.each([
    ["the browser does not tell the permission", null, REFUSED, true],
    ["the question was closed without an answer", "prompt", REFUSED, false],
    ["another application uses the camera", "granted", new DOMException("busy", "NotReadableError"), false],
  ] as const)("does not open, %s: the burst goes only if it was refused", async (_, state, reason, gone) => {
    if (state) permission(state);
    scan.camera.openCamera.mockRejectedValue(reason);
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    fireEvent.click(await screen.findByTestId("scan-camera-close"));
    if (gone) expect(await screen.findByTestId("scan-camera-refused")).toBeInTheDocument();
    else expect(screen.getByTestId("scan-start")).toBeInTheDocument();
  });

  it("the camera stops, or shows nothing: says so", async () => {
    const camera = stream();
    scan.camera.openCamera.mockResolvedValue(camera);
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    await waitFor(() => expect(screen.getByTestId("scan-camera-hint")).toHaveTextContent("Placez la carte"));
    act(() => void camera.track.dispatchEvent(new Event("ended")));
    fireEvent.click(await screen.findByTestId("scan-camera-close"));
    expect(scan.camera.closeCamera).toHaveBeenCalledWith(camera);

    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, value: 0 });
    let now = performance.now();
    vi.spyOn(performance, "now").mockImplementation(() => (now += 5_000));
    fireEvent.click(screen.getByTestId("scan-start"));
    expect(await screen.findByTestId("scan-camera-error")).toBeInTheDocument();
  });

  it("photo that cannot be kept: says so", async () => {
    scan.camera.takePhoto.mockRejectedValue(new Error("full"));
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    await screen.findByTestId("scan-camera");
    fireEvent.click(screen.getByTestId("scan-camera-shoot"));
    expect(await screen.findByTestId("scan-camera-error")).toHaveTextContent("n'a pas pu être gardée");
  });

  it("application hidden: the camera turns off, the burst stays and opens again on return", async () => {
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    await waitFor(() => expect(screen.getByTestId("scan-camera-hint")).toHaveTextContent("Placez la carte"));
    hide(true);
    await waitFor(() => expect(scan.camera.closeCamera).toHaveBeenCalledOnce());
    expect(screen.getByTestId("scan-camera")).toBeInTheDocument();
    expect(scan.camera.openCamera).toHaveBeenCalledOnce();
    hide(false);
    await waitFor(() => expect(scan.camera.openCamera).toHaveBeenCalledTimes(2));
  });

  it("allowed while hidden, or after closing: the camera does not stay on", async () => {
    let grant: (camera: object) => void = () => {};
    scan.camera.openCamera.mockImplementation(() => new Promise((resolve) => (grant = resolve)));
    await open();
    fireEvent.click(screen.getByTestId("scan-start"));
    await screen.findByTestId("scan-camera");
    hide(true);
    const hidden = stream();
    await act(async () => grant(hidden));
    expect(scan.camera.closeCamera).toHaveBeenCalledWith(hidden);
    hide(false);
    await waitFor(() => expect(scan.camera.openCamera).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId("scan-camera-done"));
    const late = stream();
    await act(async () => grant(late));
    expect(scan.camera.closeCamera).toHaveBeenCalledWith(late);
  });
});

describe("the server", () => {
  it("a scan read online is sent, and “only on this device” goes", async () => {
    const { db, server } = await open({ online: true });
    await seedRead(db);
    await waitFor(() => expect(server.state.scans).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId("scan-local")).toBeNull());
  });

  it("offline, it waits and says so, then leaves when the network returns", async () => {
    const { db, server } = await open();
    await seedRead(db);
    expect(await screen.findByTestId("scan-local")).toHaveTextContent("Seulement sur cet appareil");
    act(() => setOnline(true));
    await waitFor(() => expect(server.state.scans).toHaveLength(1));
  });

  it("a scan from another device shows the server's photo, or says that it is missing", async () => {
    const { db } = await open();
    await act(async () => {
      await db.scans.put({ id: "other", takenAt: Date.now(), photo: null, status: "read", reading: READING, shot: { capture: "auto" }, sentAt: 1 });
    });
    const image = await screen.findByTestId("scan-photo");
    expect(image).toHaveAttribute("src", expect.stringMatching(/\/scans\/other\/image$/));
    fireEvent.error(image);
    expect(await screen.findByText("Photo indisponible hors ligne")).toBeInTheDocument();
  });

  it("reads whatever the screen open", async () => {
    const app = await renderApp({ online: false, hash: "#/decks", catalog: true });
    const db = scansDbOf(app.runtime.db.name);
    await act(async () => void (await addScan(db, photo())));
    await waitFor(async () => expect((await listScans(app.runtime.db, db))[0]).toMatchObject({ status: "read" }));
  });
});
