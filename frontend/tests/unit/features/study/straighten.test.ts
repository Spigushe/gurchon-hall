import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { straighten } from "../../../../src/features/study/straightenClient";
import { straightenPhoto } from "../../../../src/features/study/straightenPhoto";

const scan = vi.hoisted(() => ({ locateCard: vi.fn() }));
vi.mock("gurchon-card-scan", async (original) => ({ ...(await original<object>()), ...scan }));

/** A card found surely (`score`), tilted by `tilt` degrees. */
const box = (tilt: number, score = 0.9) => ({ rotation: 0, tilt, score });

describe("straightening a photo", () => {
  const close = vi.fn();
  const sizes: number[][] = [];
  const context = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    sizes.length = 0;
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 1500, height: 2000, close })));
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(width: number, height: number) {
          sizes.push([width, height]);
        }
        getContext = () => context;
        convertToBlob = async () => "turned";
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("turns the whole photo by the angle of the card", async () => {
    scan.locateCard.mockReturnValue(box(-90));
    expect(await straightenPhoto(new Blob())).toEqual({ status: "turned", photo: "turned", angle: 90 });
    expect(sizes).toEqual([
      [360, 480],
      [2000, 1500],
    ]);
    expect(context.rotate).toHaveBeenCalledWith(Math.PI / 2);
    expect(close).toHaveBeenCalledOnce();
  });

  it("leaves a straight card, or one it is not sure of", async () => {
    scan.locateCard.mockReturnValue(box(0));
    expect(await straightenPhoto(new Blob())).toEqual({ status: "straight" });
    scan.locateCard.mockReturnValue(box(10, 0.3));
    expect(await straightenPhoto(new Blob())).toEqual({ status: "notFound" });
  });

  it("any failure leaves the photo as it was taken", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("unreadable")));
    expect(await straightenPhoto(new Blob())).toEqual({ status: "failed" });
  });
});

describe("the worker", () => {
  class FakeWorker extends EventTarget {
    terminate = vi.fn();
    constructor(readonly postMessage: (this: FakeWorker) => void) {
      super();
    }
  }
  const ask = (answer: (this: FakeWorker) => void) => {
    const worker = new FakeWorker(answer);
    return { worker, result: straighten(new Blob(), () => worker as unknown as Worker) };
  };

  it("gives its answer, then stops", async () => {
    const { worker, result } = ask(function () {
      this.dispatchEvent(new MessageEvent("message", { data: { status: "straight" } }));
    });
    expect(await result).toEqual({ status: "straight" });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("broken, missing or too slow: failed", async () => {
    const broken = ask(function () {
      this.dispatchEvent(new Event("error"));
    });
    expect(await broken.result).toEqual({ status: "failed" });
    const missing = straighten(new Blob(), () => {
      throw new Error("no worker");
    });
    expect(await missing).toEqual({ status: "failed" });
    vi.useFakeTimers();
    const slow = ask(() => {});
    vi.advanceTimersByTime(30_000);
    vi.useRealTimers();
    expect(await slow.result).toEqual({ status: "failed" });
    expect(slow.worker.terminate).toHaveBeenCalledOnce();
  });
});
