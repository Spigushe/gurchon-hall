import { useCallback, useEffect, useState } from "react";

/** Null if the browser does not tell. */
const query = async (): Promise<PermissionStatus | null> => {
  try {
    return await navigator.permissions.query({ name: "camera" as PermissionName });
  } catch {
    return null;
  }
};

/**
 * Whether the person refused the camera to the application. Follows the browser's setting; a browser
 * that does not tell is only known to refuse once it has (`onRefused`), until the next opening.
 */
export function useCameraRefused(): { refused: boolean; onRefused: () => void } {
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    let status: PermissionStatus | null = null;
    let left = false;
    const follow = () => setRefused(status?.state === "denied");
    void query().then((found) => {
      if (left || !found) return;
      status = found;
      follow();
      status.addEventListener("change", follow);
    });
    return () => {
      left = true;
      status?.removeEventListener("change", follow);
    };
  }, []);

  // A question closed without an answer is no refusal: the browser will ask again.
  const onRefused = useCallback(() => {
    void query().then((status) => setRefused(status === null || status.state === "denied"));
  }, []);

  return { refused, onRefused };
}
