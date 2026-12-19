import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, FileSpreadsheet, ShieldCheck, Store } from "lucide-react";

const stages = [
  { title: "Supplier feed", icon: FileSpreadsheet, labels: ["Supplier SKU", "Available", "Revision"], rows: [["ALP-029", "18", "12"], ["ALP-041", "−3", "08"], ["ALP-073", "24", "17"]], note: "The supplier calls its quantity column “Available”." },
  { title: "Validation", icon: ShieldCheck, labels: ["SKU", "Quantity", "Decision"], rows: [["ALP-029", "18", "Ready"], ["ALP-041", "−3", "Review"], ["ALP-073", "24", "Ready"]], note: "One negative quantity goes into the reject report." },
  { title: "Store inventory", icon: Store, labels: ["SKU", "In stock", "Delivery"], rows: [["ALP-029", "18", "Synced"], ["ALP-041", "5", "Held"], ["ALP-073", "24", "Synced"]], note: "The store keeps its last valid quantity for ALP-041." },
];

export function Tour({index,setIndex}:{index:number,setIndex:(value:number)=>void}) {
  const stage = stages[index];
  return <section className="tour" aria-label="Interactive example feed">
    <header><span><stage.icon size={21}/>{stage.title}</span><small>Example · {index + 1} / 3</small></header>
    <div key={index} className="tour-data" aria-live="polite">
      <table><thead><tr>{stage.labels.map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{stage.rows.map(([sku, quantity, state], i) => <tr key={sku}>
          <td>{sku}</td><td>{quantity}</td><td><span className={index ? i === 1 ? "held" : "valid" : ""}>{index > 0 && i !== 1 && <Check size={14}/>}{state}</span></td>
        </tr>)}</tbody>
      </table>
      <p>{stage.note}</p>
    </div>
    <div className="tour-nav">
      <button aria-label="Previous step" onClick={()=>setIndex((index+2)%3)}><ArrowLeft size={17}/></button>
      {stages.map((s,i)=><button key={s.title} aria-pressed={i===index} onClick={()=>setIndex(i)}>{["Import","Check","Sync"][i]}</button>)}
      <button aria-label="Next step" onClick={()=>setIndex((index+1)%3)}><ArrowRight size={17}/></button>
    </div>
  </section>;
}

const parts = [
  ["Upload", "The API signs a short-lived URL. Storage keeps the uploaded version, so replacing a file cannot change a queued import."],
  ["Validate", "The worker checks each SKU, quantity and version. It writes accepted stock and delivery jobs in the same database transaction."],
  ["Deliver", "A separate queue lets the storefront recover while imports continue. Repeated deliveries use the same job ID."],
  ["Reconcile", "The destination checks each version before writing. A late update can never replace a newer quantity."],
];

export function Architecture() {
  const [index,select]=useState(0);
  return <section className="wrap chapter architecture">
    <div className="kicker">System architecture</div>
    <h2>Follow a stock update.</h2>
    <div className="pipeline">{parts.map(([name],i)=><button key={name} onClick={()=>select(i)} aria-pressed={index===i}>
      <strong>{name}</strong><small>{["API + S3","PostgreSQL","SQS worker","Storefront"][i]}</small>
    </button>)}</div>
    <p aria-live="polite">{parts[index][1]}</p>
  </section>;
}
