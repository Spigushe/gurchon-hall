import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guideRect } from "gurchon-card-scan";
import { createAim, type AimFrame } from "../../../../src/features/scan/aim";
import {
  closeCamera,
  createFrameGrabber,
  importPhoto,
  openCamera,
  setZoom,
  takePhoto,
  tuneCamera,
} from "../../../../src/features/scan/camera";

const streamOf = (capabilities?: object, applyConstraints = vi.fn(async () => {})) => {
  const track = { stop: vi.fn(), applyConstraints, getCapabilities: capabilities && (() => capabilities) };
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream };
};

/** An aim image: light table, and the dark card in the frame if `shade` is given. */
function frame(shade: number | null, sharpness = 1000): AimFrame {
  const width = 240;
  const height = 320;
  const gray = new Uint8Array(width * height).fill(220);
  const rect = guideRect(width, height);
  if (shade !== null) {
    for (let y = Math.round(rect.y); y < rect.y + rect.height; y += 1) {
      for (let x = Math.round(rect.x); x < rect.x + rect.width; x += 1) {
        gray[y * width + x] = 20 + ((Math.floor(x / 20) * shade + Math.floor(y / 20) * 3) % 5) * 12;
      }
    }
  }
  return { gray, width, height, sharpness };
}

describe("createAim", () => {
  it("fires on a still and sharp card, once, then on the next one", () => {
    const aim = createAim();
    expect(aim.push(frame(null))).toMatchObject({ found: false, fire: false, hint: "frame" });
    const until = (shade: number) => {
      for (let i = 0; i < 60; i += 1) if (aim.push(frame(shade)).fire) return true;
      return false;
    };
    expect(until(2)).toBe(true);
    aim.taken();
    expect(aim.push(frame(2))).toMatchObject({ found: true, fire: false, hint: "next" });
    for (let i = 0; i < 20; i += 1) aim.push(frame(null));
    expect(until(4)).toBe(true);
  });

  it("remembering a card before any image has no effect", () => {
    const aim = createAim();
    aim.taken();
    expect(aim.push(frame(null)).fire).toBe(false);
  });
});

describe("the camera", () => {
  it("opens at the back, is set, closes", async () => {
    const { stream, track } = streamOf({ focusMode: ["continuous"], zoom: { min: 0.5, max: 8, step: 0.5 } });
    const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>(async () => stream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    expect(await openCamera()).toBe(stream);
    expect(getUserMedia.mock.calls[0][0]).toMatchObject({ audio: false, video: { facingMode: { ideal: "environment" } } });
    expect(await tuneCamera(stream)).toEqual({ min: 1, max: 2.5, step: 0.5, value: 2 });
    expect(track.applyConstraints.mock.calls).toEqual([
      [{ advanced: [{ focusMode: "continuous" }] }],
      [{ advanced: [{ zoom: 2 }] }],
    ]);
    closeCamera(stream);
    expect(track.stop).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("no useful zoom, no setting; a refused setting breaks nothing", async () => {
    expect(await tuneCamera(streamOf().stream)).toBeNull();
    expect(await tuneCamera(streamOf({ zoom: { min: 1, max: 1 } }).stream)).toBeNull();
    expect(await tuneCamera(streamOf({ zoom: { min: 1, max: 1.5 } }).stream)).toMatchObject({ step: 0.1, value: 1.5 });
    const refused = streamOf({}, vi.fn(() => Promise.reject(new Error("refused"))));
    await expect(setZoom(refused.stream, 2)).resolves.toBeUndefined();
  });
});

describe("the images", () => {
  let sizes: string[] = [];
  let blob: Blob | null = null;
  let context: object | null = null;
  beforeEach(() => {
    sizes = [];
    blob = new Blob(["jpeg"]);
    context = {};
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      return (
        context && {
          canvas: this,
          drawImage: () => sizes.push(`${this.width}x${this.height}`),
          getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(9) }),
        }
      ) as never;
    });
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(blob));
  });
  afterEach(() => vi.unstubAllGlobals());
  const video = { videoWidth: 3000, videoHeight: 4000 } as HTMLVideoElement;

  it("the aim reads a shrunk image, and falls back on the video if shrinking fails", async () => {
    const close = vi.fn();
    const bitmap = vi.fn().mockRejectedValue(new Error("no")).mockResolvedValueOnce({ close }).mockResolvedValueOnce({ close });
    vi.stubGlobal("createImageBitmap", bitmap);
    const grab = createFrameGrabber(video);
    expect(await grab()).toMatchObject({ width: 240, height: 320, sharpness: 0 });
    // The sharpness comes from a piece of the image: reading all of it slows the burst down.
    expect(bitmap).toHaveBeenLastCalledWith(video, expect.any(Number), expect.any(Number), 480, 320);
    expect(close).toHaveBeenCalledTimes(2);
    expect((await grab()).gray).toHaveLength(240 * 320);
  });

  it("a kept photo is shrunk to a short side of 1600 px, a small image stays as it is", async () => {
    expect(await takePhoto(video)).toBe(blob);
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", async () => ({ width: 800, height: 1000, close }));
    await importPhoto(new Blob(["x"]));
    expect(sizes).toEqual(["1600x2133", "800x1000"]);
    expect(close).toHaveBeenCalledOnce();
  });

  it("says when the image cannot be produced", async () => {
    blob = null;
    await expect(takePhoto(video)).rejects.toThrow("taken");
    context = null;
    expect(() => takePhoto(video)).toThrow("Canvas unavailable.");
  });
});
