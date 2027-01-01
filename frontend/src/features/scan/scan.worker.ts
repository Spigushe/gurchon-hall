import { createScanHandler, type ScanRequest } from "./scanProtocol";

/** Off the main thread: reading a card takes several seconds. */
const handle = createScanHandler();

self.addEventListener("message", (event: MessageEvent<ScanRequest>) => {
  void handle(event.data).then((response) => self.postMessage(response));
});
