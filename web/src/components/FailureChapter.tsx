import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, TriangleAlert } from "lucide-react";
import { SectionLead } from "@/components/SectionLead";
import { AnimatedNumber } from "@/components/ui/skiper-ui/skiper37";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/skiper-ui/skiper101";
import { request, setFault, type FaultMode, type ImportStatus } from "@/lib/api";
import { GRAFANA_URL, jaegerSearchUrl } from "@/lib/config";
import { isSettled, type Sample } from "@/hooks/useImportStatus";

const MODES: { mode: FaultMode; label: string; hint: string }[] = [
  { mode: "healthy", label: "Healthy", hint: "The storefront accepts every write." },
  { mode: "throttle", label: "Throttle", hint: "The storefront answers HTTP 429. Workers back off and retry." },
  { mode: "timeout", label: "Timeout", hint: "The write commits, then the reply takes 7 seconds. The worker cannot tell whether it landed, so it retries safely." },
  { mode: "offline", label: "Offline", hint: "The storefront answers HTTP 503. Batches wait in the queue." },
];

/** Endpoint graph: thin bars with a dot on top, one per API sample of the pending backlog. */
function BacklogGraph({ samples }: { samples: Sample[] }) {
  const shown = samples.slice(-32);
  const max = Math.max(1, ...shown.map((s) => s.pending));
  if (shown.length < 2) {
    return (
      <p className="t-small flex h-[120px] items-center text-ice/60">
        Waiting for samples. Upload a feed while the storefront is offline to watch the backlog build.
      </p>
    );
  }
  return (
    <div
      className="flex h-[120px] items-end gap-2"
      role="img"
      aria-label={`Pending batches over the last ${shown.length} samples, from ${shown[0].pending} to ${shown[shown.length - 1].pending}`}
    >
      {shown.map((s, i) => {
        const h = Math.max(4, (s.pending / max) * 100);
        return (
          <div key={s.t + "-" + i} className="flex w-2 flex-col items-center" style={{ height: `${h}%` }}>
            <span className="block size-2 shrink-0 rounded-full bg-ice" />
            <span className="block w-2 flex-1 rounded-b-full bg-gradient-to-b from-ice/35 to-transparent" />
          </div>
        );
      })}
    </div>
  );
}

export function FailureChapter({
  activeId,
  live,
  samples,
}: {
  activeId: string | null;
  live: ImportStatus | null;
  samples: Sample[];
}) {
  const [mode, setMode] = useState<{ mode: FaultMode; at: Date } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drain, setDrain] = useState<{ seconds: number; batches: number } | null>(null);
  const recovery = useRef<{ t: number; batches: number } | null>(null);

  useEffect(()=>{
    const controller=new AbortController();
    request<{mode:FaultMode}>("/workspace",{signal:controller.signal})
      .then(({mode})=>{if(!controller.signal.aborted)setMode(previous=>previous??{mode,at:new Date()});})
      .catch(()=>{/* Leave the controls available for recovery. */});
    return ()=>controller.abort();
  },[]);

  const choose = async (next: FaultMode) => {
    setBusy(true);
    setError(null);
    try {
      await setFault(next);
      // Recovery is only measured when it starts with a real backlog.
      if (next === "healthy" && live && live.pending > 0 && mode && mode.mode !== "healthy") {
        recovery.current = { t: performance.now(), batches: live.pending };
        setDrain(null);
      } else if (next !== "healthy") {
        recovery.current = null;
      }
      setMode({ mode: next, at: new Date() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The storefront mode could not be changed.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (recovery.current && isSettled(live)) {
      setDrain({ seconds: (performance.now() - recovery.current.t) / 1000, batches: recovery.current.batches });
      recovery.current = null;
    }
  }, [live]);

  return (
    <section className="deep-chapter mt-[144px] py-[96px]" aria-labelledby="failure-heading">
      <div className="shell">
        <SectionLead
          id="failure"
          eyebrow="03 / Failure demo"
          title="Break the storefront."
          fade="The backlog holds."
          dark
        >
          Pick how the fake storefront behaves, upload a feed and watch pending batches wait. Switch it back to
          healthy and they drain without applying a change twice.
        </SectionLead>
        <span id="failure-heading" className="sr-only">Failure demo</span>

        <div className="mt-12 grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div role="group" aria-label="Fake storefront mode" className="grid grid-cols-2 gap-3">
              {MODES.map((m) => (
                <Tooltip key={m.mode}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="btn btn-glass h-12"
                      aria-pressed={mode?.mode === m.mode}
                      disabled={busy}
                      onClick={() => void choose(m.mode)}
                    >
                      {m.label}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-[260px]">{m.hint}</TooltipContent>
                </Tooltip>
              ))}
            </div>
            <p className="t-small mt-4 text-ice/70" aria-live="polite">
              {mode
                ? `Last confirmed ${mode.mode} at ${mode.at.toLocaleTimeString()}.`
                : "Waiting for storefront status."}
            </p>
            {error ? (
              <p role="alert" className="t-small mt-3 flex items-start gap-2 text-[#f0a37a]">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            ) : null}
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={GRAFANA_URL} target="_blank" rel="noreferrer" className="btn btn-glass">
                Grafana dashboard <ArrowUpRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </a>
              <a
                href={activeId ? jaegerSearchUrl(activeId) : "#"}
                target="_blank"
                rel="noreferrer"
                aria-disabled={!activeId}
                className={`btn btn-glass ${activeId ? "" : "pointer-events-none opacity-50"}`}
                tabIndex={activeId ? 0 : -1}
              >
                Trace this import <ArrowUpRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Icy glass tray holding the live backlog. */}
          <div className="rounded-xl bg-ice/[0.06] p-3 shadow-[0_0_0_1px_rgba(193,232,239,0.12)_inset,0_-1px_0_rgba(193,232,239,0.18)_inset] lg:col-span-7">
            <div className="rounded-lg bg-ice/[0.1] p-6 shadow-[0_0_0_1px_rgba(193,232,239,0.14)] backdrop-blur-sm">
              <div className="flex flex-wrap items-end justify-between gap-6">
                <div>
                  <p className="t-caption text-ice/60">Batches pending</p>
                  <p className="t-stat mt-1 text-ice">
                    {live ? <AnimatedNumber value={live.pending} /> : "No import"}
                  </p>
                </div>
                <div>
                  <p className="t-caption text-ice/60">Batches delivered</p>
                  <p className="t-stat mt-1 text-ice">{live ? <AnimatedNumber value={live.delivered} /> : "No import"}</p>
                </div>
                <div>
                  <p className="t-caption text-ice/60">Last drain, measured here</p>
                  <p className="t-stat mt-1 text-ice">{drain ? `${drain.seconds.toFixed(1)} s` : "Not yet"}</p>
                </div>
              </div>
              <div className="mt-8">
                <BacklogGraph samples={samples} />
                <p className="t-caption mt-3 text-ice/50">
                  One bar per API sample of the pending backlog, taken about every 0.8 s while the import is unsettled.
                </p>
              </div>
              {drain ? (
                <p className="t-small mt-4 text-ice/80">
                  {drain.batches.toLocaleString("en-US")} batches drained in {drain.seconds.toFixed(1)} s after the storefront was set to
                  healthy. One browser, one worker, this feed: not a throughput claim.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
