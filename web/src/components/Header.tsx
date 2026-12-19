import { Theme } from "../Theme";
import { ArrowRight, ChevronRight } from "lucide-react";
import { TextRoll } from "@/components/ui/skiper-ui/skiper58";
import { GRAFANA_URL } from "@/lib/config";

const NAV = [
  { href: "#upload", label: "Upload" },
  { href: "#status", label: "Status" },
  { href: "#failure", label: "Failure demo" },
];

export function Header({ apiOk }: { apiOk: boolean | null }) {
  const state = apiOk === null ? "Checking the API" : apiOk ? "API reachable" : "API unreachable";
  return (
    <>
      <div className="flex h-10 items-center justify-center gap-2.5 px-5 text-[14px] font-medium leading-[1.1] text-white [background:linear-gradient(90deg,#3e5199_0%,#5568ad_100%)]">
        <span className="flex items-center gap-2" role="status">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${apiOk ? "bg-[#9fe6c4]" : apiOk === false ? "bg-[#f0a37a]" : "bg-white/50"}`}
          />
          {state}
        </span>
        <a
          href={GRAFANA_URL}
          target="_blank"
          rel="noreferrer"
          className="hidden items-center gap-1.5 text-white/70 transition hover:text-white hover:brightness-110 sm:flex"
        >
          Open the Grafana dashboard <ArrowRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </a>
      </div>
      <div className="sticky top-3 z-50 mt-3 px-3">
      <div className="liquid liquid-refract mx-auto flex h-14 max-w-[1112px] items-center justify-between pl-4 pr-2">
        <a href="/" className="flex items-center gap-2.5 rounded-lg text-[16px] font-semibold tracking-[-0.01em] text-navy" aria-label="SupplierSync overview">
          <img src="/favicon.svg" alt="" className="size-6" />
          SupplierSync
        </a>
        <nav aria-label="Sections" className="hidden items-center md:flex">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-label={item.label}
              className="rounded-lg px-4 py-2 text-[14px] font-medium leading-[1.5] text-heading-ink transition-[background-color,box-shadow] duration-200 hover:bg-black/[0.02] hover:shadow-[0_0_1px_0_rgba(0,0,0,0.25)]"
            >
              <span aria-hidden="true">
                <TextRoll>{item.label.replace(" ", "\u00A0")}</TextRoll>
              </span>
            </a>
          ))}
        </nav>
        <Theme />
        <a href="#upload" className="btn btn-secondary">
          Upload a feed
          <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </a>
      </div>
      </div>
    </>
  );
}
