import { useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronDown, FileSpreadsheet, Menu, Pause, Play, RefreshCw, X } from "lucide-react";
import { GlassDefs } from "@/components/GlassDefs";
import { Validator } from "./Validator";
import "./sales.css";

const contact = import.meta.env.VITE_CONTACT_EMAIL?.trim();
const links = [["How it works", "#how"], ["Recovery demo", "#proof"], ["FAQ", "#questions"]];

function Brand() {
  return <a className="brand" href="/" aria-label="SupplierSync home">
    <span><RefreshCw size={21} strokeWidth={2.6} /></span>SupplierSync
  </a>;
}

function Navigation() {
  const [open, setOpen] = useState(false);
  return <nav aria-label="Main" onKeyDown={event => {
    if (event.key === "Escape") setOpen(false);
  }}>
    <div className="wrap nav-row">
      <Brand />
      <div id="sales-links" data-open={open}>
        {links.map(([label, url]) => <a key={url} href={url} onClick={() => setOpen(false)}>{label}</a>)}
      </div>
      <a className="action ink" href="/console">Open console <ArrowUpRight size={17} /></a>
      <button className="menu" aria-controls="sales-links" aria-expanded={open} aria-label="Toggle navigation" onClick={() => setOpen(!open)}>
        {open ? <X /> : <Menu />}
      </button>
    </div>
  </nav>;
}

function SyncEngine() {
  const [paused, setPaused] = useState(false);
  return <figure className="engine" data-paused={paused} aria-label="A supplier stock file passes through validation before reaching the store">
    <div className="machine" aria-hidden="true">
      <div className="mesh" />
      <svg className="tracks" viewBox="0 0 640 560" fill="none">
        {Array.from({ length: 7 }, (_, index) => {
          const y = index * 13;
          return <g key={index} transform={`translate(0 ${y})`}>
            <path d="M-50 37H50Q68 37 81 50L292 261H430L555 386Q570 401 590 401H740" />
            <path className="pulse" style={{ animationDelay: `-${index * 0.79}s` }} d="M-50 37H50Q68 37 81 50L292 261H430L555 386Q570 401 590 401H740" />
          </g>;
        })}
      </svg>
      <div className="machine-shadow" />
      <img src="/sync-engine.webp" width="1180" height="1180" fetchPriority="high" alt="" />
      <div className="tag source"><FileSpreadsheet size={22} />supplier.csv</div>
      <div className="tag result"><span><Check size={15} strokeWidth={3} /></span>Stock synced</div>
    </div>
    <button className="motion-toggle" aria-label={paused ? "Play animation" : "Pause animation"} onClick={() => setPaused(!paused)}>
      {paused ? <Play size={14} /> : <Pause size={14} />}
    </button>
  </figure>;
}

const steps = [
  ["Import your feed", "Upload a CSV, Excel workbook or JSON file. Each import gets a permanent ID and a link to its progress."],
  ["Catch bad rows", "Check quantities, SKUs and versions. Download a report that tells you which rows to fix while valid stock moves ahead."],
  ["Keep the latest stock", "If version 11 arrives after version 12, the store keeps version 12. Repeated deliveries are safe, even after a timeout."],
];

const questions = [
  ["What should my file look like?", "Use three fields per record — sku, quantity and version. Quantity can be zero. Increase the version whenever stock changes for a SKU. Excel imports read the first sheet."],
  ["What if my storefront goes offline?", "SupplierSync keeps accepting imports. Delivery retries with increasing delays. After five failed attempts, a batch moves to a dead-letter queue for an operator to replay once the store is healthy."],
  ["Can I see which rows failed?", "Yes. Open the import in the console and download its reject report. Each entry points to the problem row and gives a reason. Correct those entries and send an updated feed."],
  ["Does the demo change my live store?", "The console uses a simulated storefront. You can take it offline, restore it and inspect delivered stock without connecting a store account."],
];

export default function Landing() {
  const [active, setActive] = useState(0);
  return <div className="sales">
    <GlassDefs />
    <Navigation />
    <main>
      <section className="intro">
        <div className="wrap hero-grid">
          <div className="pitch">
            <div className="kicker"><i /> Inventory automation</div>
            <h1>Supplier files in.<br /><em>Accurate stock out.</em></h1>
            <p>Turn supplier spreadsheets into reliable stock updates. Catch bad rows, block stale quantities and keep orders moving through outages.</p>
            <div className="actions">
              <a className="action blue" href="/console">See the outage demo <ArrowRight size={18} /></a>
              <a className="action plain" href="#how">How it works <ArrowDown size={16} /></a>
            </div>
          </div>
          <SyncEngine />
        </div>
      </section>
      <div className="measure">
        <div className="wrap metrics">
          <a href="#proof"><span className="kicker">Recovery test</span>See the results <ArrowUpRight size={16} /></a>
          {[
            ["20,000", "Stock records"], ["78", "Batches queued"], ["115s", "Time to recover"], ["v12", "Version retained"],
          ].map(([value, name]) => <div key={name}><strong>{value}</strong><span>{name}</span></div>)}
        </div>
      </div>
      <section className="wrap chapter workflow" id="how">
        <div>
          <div className="kicker">How it works</div>
          <h2>One clean path<br />to your store.</h2>
          {steps.map(([name, copy], i) => <div className="step" key={name}>
            <button aria-expanded={active === i} aria-controls={`step-${i}`} onClick={() => setActive(active === i ? -1 : i)}>
              <span>{name}</span><ChevronDown size={20} />
            </button>
            <div className="answer" id={`step-${i}`} aria-hidden={active !== i}><div><p>{copy}</p></div></div>
          </div>)}
        </div>
        <div className="flow-stage" data-step={active}><Validator /></div>
      </section>
      <section id="proof" className="recovery">
        <div className="wrap chapter">
          <div className="kicker">Recorded recovery test</div>
          <h2>The store went down.<br />The feed kept moving.</h2>
          <div className="replay">
            <video src="/recovery.mp4" controls playsInline preload="metadata" poster="/replay.webp" aria-label="Three-minute replay of the measured local outage test" />
            <div>
              <h3>One worker. 80 batches.</h3>
              <p>Two batches reached the demo store before the outage. The other 78 waited for delivery. After service returned, the backlog cleared in 115 seconds.</p>
              <p>The last check sent version 11 after version 12. The store kept version 12.</p>
              <a className="action light" href="/console">Run your own test <ArrowRight size={17} /></a>
              <small>Local test with PostgreSQL and Floci. Recovery time varies with workload and retry timing.</small>
            </div>
          </div>
        </div>
      </section>
      <section className="wrap chapter faq" id="questions">
        <h2>Questions</h2>
        <div>{questions.map(([question, answer]) => <details key={question}>
          <summary>{question}<ChevronDown size={19} /></summary><p>{answer}</p>
        </details>)}</div>
      </section>
      <section className="closing" id="audit">
        <h2>{contact ? "Bring us your hardest feed." : "Try a feed of your own."}</h2>
        <p>{contact ? "Send a sample for a free feed audit." : "Start with a sample or upload your own stock file."}</p>
        <a className="action blue" href={contact ? `mailto:${contact}?subject=Supplier%20feed%20audit` : "/console"}>
          {contact ? "Request a free audit" : "Open the console"} <ArrowRight size={17} />
        </a>
      </section>
    </main>
    <footer className="wrap">
      <Brand />
      <a href="#how">How it works</a>
      <a href="#proof">Recovery demo</a>
      <a href="/console">Console ↗</a>
      <a href="https://github.com/MarselOtska">© 2026 Marsel Otska</a>
    </footer>
  </div>;
}
