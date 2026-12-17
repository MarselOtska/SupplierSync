import { DotIcon } from "@/components/DotField";
import { GRAFANA_URL, JAEGER_URL, jaegerSearchUrl } from "@/lib/config";
import { downloadText, sampleCsv } from "@/lib/csv";

function Route({
  icon,
  title,
  caption,
  href,
  onClick,
}: {
  icon: "download" | "queues" | "trace";
  title: string;
  caption: string;
  href?: string;
  onClick?: () => void;
}) {
  const body = (
    <>
      <DotIcon kind={icon} />
      <span>
        <span className="block text-[16px] font-semibold leading-[1.1] text-navy">{title}</span>
        <span className="t-caption mt-2 block text-muted-ink">{caption}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" className="route-card">
      {body}
    </a>
  ) : (
    <button type="button" onClick={onClick} className="route-card">
      {body}
    </button>
  );
}

const GROUPS = [
  { title: "Page", links: [["Upload", "#upload"], ["Status", "#status"], ["Failure demo", "#failure"]] },
  { title: "Tools", links: [["Grafana", GRAFANA_URL], ["Jaeger", JAEGER_URL], ["API health", "/api/health/ready"]] },
];

export function Closing({ activeId }: { activeId: string | null }) {
  return (
    <section className="mt-[72px] pb-3">
      <div className="closing-panel">
        <div className="shell py-[72px]">
          <h2 className="max-w-[640px] text-[clamp(36px,6vw,60px)] font-semibold leading-none tracking-[-0.01em] text-navy">
            Break it, then recover.
          </h2>
          <p className="mt-4 text-[18px] leading-6 text-navy/60">Run the failure demo on a feed of your own.</p>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            <Route
              icon="download"
              title="Download a sample feed"
              caption="20,000 rows and one malformed row, ready to upload."
              onClick={() => downloadText("suppliersync-sample-20000.csv", sampleCsv(20000).text)}
            />
            <Route icon="queues" title="Watch the queues" caption="Queue age, import duration, sync failures and dead letters." href={GRAFANA_URL} />
            <Route
              icon="trace"
              title="Follow a trace"
              caption={activeId ? "Search Jaeger for the current import." : "Open Jaeger and search by import ID."}
              href={activeId ? jaegerSearchUrl(activeId) : JAEGER_URL}
            />
          </div>
          <div className="mt-[72px] grid gap-10 border-t border-edge pt-10 md:grid-cols-[1fr_auto_auto_auto] md:gap-[40px]">
            <div>
              <p className="flex items-center gap-2.5 text-[16px] font-semibold tracking-[-0.01em] text-navy">
                <img src="/favicon.svg" alt="" className="size-6" />
                SupplierSync
              </p>
              <p className="t-small mt-3 max-w-[300px] text-muted-ink">
                A portfolio project. Figures on this page come from the live API, not from a forecast.
              </p>
            </div>
            {GROUPS.map((g) => (
              <nav key={g.title} aria-label={g.title}>
                <p className="text-[14px] font-medium leading-[1.1] tracking-[-0.01em] text-heading-ink">{g.title}</p>
                <ul className="mt-5 grid gap-5">
                  {g.links.map(([label, href]) => (
                    <li key={label}>
                      <a
                        href={href}
                        {...(href.startsWith("#") ? {} : { target: "_blank", rel: "noreferrer" })}
                        className="text-[14px] font-light leading-[1.5] text-muted-ink transition-colors duration-200 hover:text-heading-ink"
                      >
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
            <nav aria-label="Credits">
              <p className="text-[14px] font-medium leading-[1.1] tracking-[-0.01em] text-heading-ink">Credits</p>
              <ul className="mt-5 grid gap-5">
                <li>
                  <a href="https://github.com/MarselOtska" className="text-sm text-heading-ink">
                    © 2026 Marsel Otska
                  </a>
                </li>
                <li>
                  <a
                    href="https://skiper-ui.com"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[14px] font-light leading-[1.5] text-muted-ink transition-colors duration-200 hover:text-heading-ink"
                  >
                    Interactions by Skiper UI
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </div>
      </div>
    </section>
  );
}
