import { useCallback, useEffect, useRef, useState } from "react";
import { useApiClient } from "../../app/apiClientContext";
import { listBenches, listPhotos, type PhotoPage } from "./studyApi";
import type { StudyBench, StudySource } from "./studyModel";

interface StudyData extends PhotoPage {
  benches: StudyBench[];
}

/** The photos sent and the benches, read from the server; `reload` after each change. */
export function useStudyPhotos(source: StudySource | null) {
  const client = useApiClient();
  const [data, setData] = useState<StudyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  /** Only the last request counts: a filter changed on the way drops the previous one. */
  const load = useCallback(
    async (offset: number) => {
      const request = ++latest.current;
      try {
        const [page, benches] = await Promise.all([listPhotos(client, source, offset), listBenches(client)]);
        if (request !== latest.current) return;
        setError(null);
        setData((current) => ({
          benches,
          total: page.total,
          items: offset === 0 || !current ? page.items : [...current.items, ...page.items],
        }));
      } catch (failure) {
        if (request === latest.current) setError((failure as Error).message);
      }
    },
    [client, source],
  );

  useEffect(() => {
    // Outside the render of the effect: the answer comes later.
    void Promise.resolve().then(() => load(0));
    return () => {
      latest.current += 1;
    };
  }, [load]);

  return {
    data,
    error,
    reload: useCallback(() => load(0), [load]),
    more: useCallback(() => load(data?.items.length ?? 0), [load, data]),
  };
}
