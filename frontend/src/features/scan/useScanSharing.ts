import { useCallback, useState } from "react";
import { useLiveQuery } from "../../offline/react";
import { readLocalAccount, useVtesOffline } from "../../offline/vtes";

/**
 * Whether the scans of the account may join the study set: `null` as long as nobody answered,
 * `undefined` as long as the server has not said. The choice is queued, so it works offline.
 */
export function useScanSharing() {
  const { db, actions } = useVtesOffline();
  const account = useLiveQuery(useCallback(() => readLocalAccount(db), [db]));
  const [failed, setFailed] = useState(false);
  const choose = (enabled: boolean) => {
    setFailed(false);
    actions.setScanSharing(enabled).catch(() => setFailed(true));
  };
  return { answer: account?.scan_sharing, choose, failed };
}
