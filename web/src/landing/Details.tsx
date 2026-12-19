import { ArrowRight } from "lucide-react";
import { Architecture } from "./Tour";

export function Details({ pricing }: { pricing: boolean }) {
  const email=import.meta.env.VITE_CONTACT_EMAIL?.trim();
  return <main className="wrap chapter info">
    <div className="kicker">{pricing ? "Pricing" : "Integrations"}</div>
    <h1>{pricing ? <>Start with a <em>pilot.</em></> : <>Connect your <em>catalog.</em></>}</h1>
    <p>{pricing ? "Try the sample store first. Commercial pricing is scoped to your feeds, delivery volume and support needs." : "Choose the formats your suppliers already send. Check each update before it reaches your storefront."}</p>
    <div className="offer-grid">
      {(pricing ? [
        ["Interactive demo","Free to explore","Work with sample inventory, inspect a rejected row and recover a simulated outage in your browser."],
        ["WooCommerce pilot","Custom quote","Plan a single-store rollout with a supplier feed, column mapping and a recovery rehearsal."],
        ["Agency deployment","Custom quote","Scope isolated workspaces, individual storefront connections, alert routing and operational support."],
      ] : [
        ["Supplier files","CSV · XLSX · JSON","Match supplier headings to SKU, quantity and version. Download rejected rows for correction."],
        ["Document review","Text-based PDF","Extract candidate rows locally, check each quantity and approve the records you want to send."],
        ["WooCommerce","Store connector","Install the companion plugin and connect a managed-stock catalog. The destination checks each stock version before writing."],
      ]).map(([name,label,body])=><article key={name}><h3>{name}</h3><b>{label}</b><p>{body}</p></article>)}
    </div>
    <div className="actions"><a className="action blue" href="/sandbox/index.html">Try the sandbox <ArrowRight size={17}/></a>
    {email && <a className="action plain" href={`mailto:${email}?subject=SupplierSync%20pilot`}>Discuss a pilot</a>}</div>
    {!pricing && <Architecture/>}
  </main>;
}
