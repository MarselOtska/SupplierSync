import { useEffect, useRef, useState } from "react";
import { Check, Download, TriangleAlert } from "lucide-react";
import { SectionLead } from "@/components/SectionLead";
import { ProgressiveBlur } from "@/components/ui/skiper-ui/skiper41";
import { AnimatedNumber } from "@/components/ui/skiper-ui/skiper37";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/skiper-ui/skiper101";
import type { ImportStatus } from "@/lib/api";
import { isSettled } from "@/hooks/useImportStatus";
import type { RecentImport } from "@/lib/recent";

function Metric({ label, value, caption, hint }: { label: string; value: number; caption: string; hint: string }) {
  return (
    <div className="flex flex-col gap-1 text-proof-green">
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" className="t-caption w-fit cursor-help text-left text-muted-ink underline decoration-dotted underline-offset-4">
            {label}
          </button>
        </TooltipTrigger>
        <TooltipContent>{hint}</TooltipContent>
      </Tooltip>
      <span className="t-stat">
        <AnimatedNumber value={value} />
      </span>
      <span className="t-caption text-muted-ink">{caption}</span>
    </div>
  );
}

function Timeline({ s }: { s: ImportStatus }) {
  const steps = [
    { label: "Import created", done: true },
    { label: "Upload verified and queued", done: s.status !== "awaiting_upload" },
    { label: "Rows validated and applied", done: s.status === "processed" },
    { label: "Storefront in sync", done: isSettled(s) },
  ];
  const active = steps.findIndex((x) => !x.done);
  return (
    <ol className="grid gap-4 sm:grid-cols-4" aria-label="Import timeline">
      {steps.map((step, i) => (
        <li key={step.label} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${
              step.done ? "bg-proof-green text-white" : i === active ? "bg-dot-blue text-white" : "bg-navy/10"
            }`}
          >
            {step.done ? <Check className="size-3" strokeWidth={2.5} /> : i === active ? <span className="size-1.5 animate-pulse rounded-full bg-white" /> : null}
          </span>
          <span className={`t-small ${step.done || i === active ? "text-navy" : "text-navy/40"}`}>
            {step.label}
            <span className="sr-only">{step.done ? ", done" : i === active ? ", in progress" : ", not started"}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function RejectPanel({ s }: { s: ImportStatus }) {
  const [preview, setPreview] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const urlRef = useRef<string | null>(null);
  urlRef.current = s.rejectUrl;
  const has = !!s.rejectUrl;

  useEffect(() => {
    setPreview(null);
    setFailed(false);
    if (!has || !urlRef.current) return;
    let alive = true;
    fetch(urlRef.current)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error("bad status"))))
      .then((t) => alive && setPreview(t.split(/\r?\n/).filter(Boolean).slice(0, 8)))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [has, s.id]);

  if (s.status !== "processed") {
    return <p className="t-small text-navy/60">The reject report is written when processing finishes.</p>;
  }
  if (s.rejects === 0) {
    return <p className="t-small text-navy/60">No rows were rejected, so there is no report.</p>;
  }
  return (
    <div>
      <p className="t-small text-navy/70">
        {s.rejects.toLocaleString("en-US")} {s.rejects === 1 ? "row was" : "rows were"} set aside with a reason. Nothing is dropped
        silently and nothing is retried forever.
      </p>
      {preview ? (
        <div className="relative mt-4 overflow-hidden rounded-lg bg-black/[0.035]">
          <pre className="t-code max-h-36 overflow-auto px-4 py-3 text-body-ink" tabIndex={0} aria-label="Reject report preview">
            {preview.join("\n")}
          </pre>
          {preview.length > 5 ? (
            <ProgressiveBlur position="bottom" backgroundColor="#f2f2f4" height="36px" blurAmount="3px" />
          ) : null}
        </div>
      ) : failed ? (
        <p className="t-small mt-3 text-navy/60">The preview could not be loaded. The download link still works.</p>
      ) : null}
      {s.rejectUrl ? (
        <a href={s.rejectUrl} target="_blank" rel="noreferrer" className="btn btn-secondary mt-4">
          <Download className="size-4" strokeWidth={1.5} aria-hidden="true" />
          Download the reject report
        </a>
      ) : null}
    </div>
  );
}

export function StatusSection({
  live,
  error,
  recent,
  activeId,
  onSelect,
}: {
  live: ImportStatus | null;
  error: string | null;
  recent: RecentImport[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const total = live ? live.delivered + live.pending : 0;
  const share = total > 0 ? (live!.delivered / total) * 100 : 0;
  return (
    <section className="shell pt-[120px]">
      <SectionLead id="status" eyebrow="02 / Status" title="Read it from the API." fade="Every number below is live.">
        The page polls the import every 800 ms until it is processed and every storefront batch is delivered.
      </SectionLead>

      {recent.length > 1 ? (
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Recent imports">
          {recent.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={r.id === activeId}
              onClick={() => onSelect(r.id)}
              className={`t-small rounded-lg px-3 py-1.5 font-medium transition-[background-color,box-shadow] duration-200 ${
                r.id === activeId ? "bg-navy text-white" : "bg-white/60 text-control-ink shadow-[0_0_0_1px_rgba(87,90,100,0.12)] hover:bg-white"
              }`}
            >
              {r.label} <span className="font-mono text-[11px] opacity-60">{r.id.slice(0, 6)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {!activeId ? (
        <div className="catalog-card mt-8 p-8">
          <p className="text-[16px] font-medium leading-[1.25] text-navy">No import selected</p>
          <p className="t-small mt-2 max-w-[520px] text-navy/60">
            Upload a feed above. Its row counts, rejects and storefront batches appear here as the worker reports them.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-12">
          {error ? (
            <p role="alert" className="t-small flex items-start gap-2 text-warn">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          ) : null}
          {!live && !error ? <p className="t-small text-navy/60">Reading the import</p> : null}
          {live ? (
            <>
              <Timeline s={live} />
              <div className="grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4" aria-live="polite">
                <Metric
                  label="Rows read"
                  value={live.rows}
                  caption={`${Math.max(0, live.rows - live.rejects).toLocaleString("en-US")} valid, ${live.rejects.toLocaleString("en-US")} rejected`}
                  hint="Data rows the worker has parsed so far, valid and rejected together."
                />
                <Metric
                  label="Rejected"
                  value={live.rejects}
                  caption="Listed in the reject report"
                  hint="Rows that failed validation. They are reported with a reason and never retried."
                />
                <Metric
                  label="Batches delivered"
                  value={live.delivered}
                  caption="Accepted by the storefront"
                  hint="Sync jobs the storefront has acknowledged. Each job carries up to 250 stock changes."
                />
                <Metric
                  label="Batches pending"
                  value={live.pending}
                  caption="Waiting or being retried"
                  hint="Sync jobs not yet acknowledged. They stay pending while the storefront throttles, times out or is down."
                />
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="t-caption text-muted-ink">Delivered, of the batches created so far</span>
                  <span className="t-caption text-muted-ink">{Math.round(share)}%</span>
                </div>
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-navy/10"
                  role="progressbar"
                  aria-label="Share of storefront batches delivered"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(share)}
                >
                  <div className="h-full rounded-full bg-proof-green transition-[width] duration-500" style={{ width: `${share}%` }} />
                </div>
              </div>
              <div className="catalog-card p-8">
                <h3 className="text-[16px] font-medium leading-[1.25] tracking-[-0.01em] text-navy">Reject report</h3>
                <div className="mt-3">
                  <RejectPanel s={live} />
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
