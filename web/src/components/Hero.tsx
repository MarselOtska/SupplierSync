import { ChevronRight } from "lucide-react";
import { HalftoneAtmosphere } from "@/components/DotField";
import { AnimatedNumber } from "@/components/ui/skiper-ui/skiper37";
import type { ImportStatus } from "@/lib/api";
import { isSettled } from "@/hooks/useImportStatus";

function stateLabel(s: ImportStatus) {
  if (s.status === "awaiting_upload") return "Waiting for upload";
  if (s.status === "queued") return "Queued";
  if (s.status === "processed") return s.pending === 0 ? "In sync" : "Draining to storefront";
  return s.status;
}

/** One real result, not a dashboard: the latest import, read live from the API. */
function LiveCard({ live }: { live: ImportStatus | null }) {
  return (
    <div className="liquid liquid-refract relative w-full max-w-[340px] overflow-hidden" role="group" aria-label="Latest import">
      <div className="p-5">
        <div className="flex items-center justify-between">
          <span className="t-eyebrow text-navy/50">{live ? `Import ${live.id.slice(0, 8)}` : "Latest import"}</span>
          {live ? (
            <span className="flex items-center gap-1.5 text-[12px] font-medium text-heading-ink">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${isSettled(live) ? "bg-proof-green" : "bg-dot-blue"}`}
              />
              {stateLabel(live)}
            </span>
          ) : null}
        </div>
        {live ? (
          <>
            <p className="t-stat mt-4 text-navy">
              <AnimatedNumber value={live.rows} />
              <span className="t-small ml-2 font-normal text-navy/60">rows read</span>
            </p>
            <dl className="t-small mt-4 grid grid-cols-3 gap-3">
              {[
                ["Rejected", live.rejects],
                ["Delivered", live.delivered],
                ["Pending", live.pending],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="t-caption text-muted-ink">{label}</dt>
                  <dd className="font-medium text-navy">
                    <AnimatedNumber value={Number(value)} />
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <>
            <p className="t-heading mt-4 text-navy">No import yet</p>
            <p className="t-small mt-2 text-navy/60">Upload a feed and its live status shows up here.</p>
          </>
        )}
      </div>
      <div className="t-code bg-black/[0.035] px-5 py-3 text-secondary-ink">
        {live ? (
          <>
            <span className="text-muted-ink">GET</span> /imports/{live.id.slice(0, 8)}
            <br />
            {`{ "status": "${live.status}", "pending": ${live.pending} }`}
          </>
        ) : (
          <>
            <span className="text-muted-ink">GET</span> /imports/&lt;id&gt;
            <br />
            waiting for the first upload
          </>
        )}
      </div>
    </div>
  );
}

export function Hero({ live }: { live: ImportStatus | null }) {
  return (
    <section id="top" className="relative isolate overflow-hidden">
      {/* Atmosphere extends well beyond the two columns and fades toward the copy. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-[420px] top-[430px] w-[1100px] opacity-60 sm:-right-[220px] sm:top-[-24px] sm:opacity-80 lg:-right-[120px] lg:opacity-100">
          <HalftoneAtmosphere className="h-auto w-full" />
        </div>
        <div className="absolute left-1/2 top-[90px] h-[748px] w-[1080px] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(113,210,240,0.15),transparent)]" />
        <div className="absolute inset-y-0 left-0 hidden w-[62%] bg-[linear-gradient(90deg,#f6f6f8_0%,#f6f6f8_28%,rgba(246,246,248,0)_100%)] sm:block" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-[linear-gradient(0deg,#f6f6f8,rgba(246,246,248,0))]" />
      </div>
      <div className="shell grid items-center gap-16 pb-16 pt-14 lg:min-h-[680px] lg:grid-cols-2 lg:gap-[100px]">
        <div>
          <p className="t-small inline-flex items-center gap-2 rounded-lg bg-white/60 px-3 py-1.5 font-medium text-navy shadow-catalog-edge">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-dot-blue" />
            Retries without applying a change twice
          </p>
          <h1 className="t-display mt-6 text-navy lg:w-[590px]">
            Sync supplier stock. <span className="opacity-40">Never overwrite newer.</span>
          </h1>
          <p className="t-hero-support mt-2 max-w-[440px] text-navy/60">
            Upload a CSV. SupplierSync validates every row, applies the changes in batches and keeps retrying the
            storefront until it answers.
          </p>
          <div className="mt-4 flex flex-wrap gap-3 pt-0">
            <a href="#upload" className="btn btn-primary">
              Upload a feed
              <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
            </a>
            <a href="#failure" className="btn btn-secondary">
              Break the storefront
            </a>
          </div>
        </div>
        <div className="relative flex justify-center lg:justify-end">
          <div aria-hidden="true" className="absolute right-0 top-[-22px] hidden w-full max-w-[340px] origin-top scale-[0.9] rounded-lg bg-white/50 opacity-60 blur-[1px] shadow-catalog-edge sm:block sm:h-40 lg:right-[-24px]" />
          <div aria-hidden="true" className="absolute right-0 top-[-10px] hidden w-full max-w-[340px] origin-top scale-[0.95] rounded-lg bg-white/60 opacity-80 shadow-catalog-edge sm:block sm:h-40 lg:right-[-12px]" />
          <LiveCard live={live} />
        </div>
      </div>
    </section>
  );
}
