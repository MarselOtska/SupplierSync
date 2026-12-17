import { useEffect, useState } from "react";
import { getImport, type ImportStatus } from "@/lib/api";

export interface Sample {
  t: number;
  pending: number;
  delivered: number;
}

export const isSettled = (s: ImportStatus | null) => !!s && s.status === "processed" && s.pending === 0;

/** Polls one import until it has been processed and every storefront batch is delivered. */
export function useImportStatus(id: string | null) {
  const [status, setStatus] = useState<ImportStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setStatus(null);
    setError(null);
    setSamples([]);
    if (!id) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last: ImportStatus | null = null;

    const poll = async () => {
      try {
        const s = await getImport(id, controller.signal);
        if (controller.signal.aborted) return;
        const settled = isSettled(s);
        const changed = !last || last.pending !== s.pending || last.delivered !== s.delivered || last.status !== s.status;
        last = s;
        setStatus(s);
        setError(null);
        if (!settled || changed) {
          setSamples((prev) => [...prev.slice(-39), { t: Date.now(), pending: s.pending, delivered: s.delivered }]);
        }
        // A settled import cannot create more work, so polling can stop.
        if (!settled) timer = setTimeout(poll, 800);
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : "Status request failed.");
        timer = setTimeout(poll, 2500);
      }
    };
    poll();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [id, tick]);

  return { status, error, samples, refresh: () => setTick((n) => n + 1) };
}
