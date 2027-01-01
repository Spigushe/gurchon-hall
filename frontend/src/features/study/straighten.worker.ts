import { straightenPhoto } from "./straightenPhoto";

/** Off the main thread: a card laid well askew takes several searches. */
self.addEventListener("message", (event: MessageEvent<Blob>) => {
  void straightenPhoto(event.data).then((result) => self.postMessage(result));
});
