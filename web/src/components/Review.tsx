import {useState} from "react";
import type {Sheet} from "@/lib/inspect";
const aliases=[/^(sku|suppliersku|itemcode|productcode)$/,/^(quantity|qty|available|stock)$/,/^(version|revision|rev)$/];
export function Review({sheet,approve}:{sheet:Sheet,approve:(file:Blob)=>void}){
  const [cols,map]=useState(()=>aliases.map(re=>sheet.headers.findIndex(h=>re.test(h.toLowerCase().replace(/[ _-]/g,"")))));
  const [edits,edit]=useState(()=>sheet.pdf?sheet.rows.map(r=>r.length===3?r:["","",""]):[]);
  const [included,include]=useState<number[]>([]);
  const mapped=sheet.pdf?included.map(i=>edits[i]):sheet.rows.map(row=>cols.map(c=>row[c]?.trim()));
  const valid=mapped.length>0&&new Set(cols).size===3&&!cols.includes(-1)&&mapped.every(([s,q,v])=>s&&!/[,\r\n]/.test(s)&&/^-?\d+$/.test(q)&&/^\d+$/.test(v));
  return <div className="review"><strong>{sheet.pdf?"Select verified lines only":"Match supplier columns"}</strong>
    {sheet.pdf?<div className="lines">{edits.map((row,i)=><fieldset key={i}><legend>{sheet.rows[i].join(" ")}</legend>
      <input type="checkbox" aria-label={'Include line '+(i+1)} checked={included.includes(i)} onChange={e=>include(e.target.checked?[...included,i]:included.filter(n=>n!==i))}/>
      {row.map((cell,j)=><input key={j} aria-label={sheet.headers[j]} placeholder={sheet.headers[j]} value={cell} onChange={e=>edit(edits.map((r,n)=>n===i?r.map((x,k)=>k===j?e.target.value:x):r))}/>)}
    </fieldset>)}</div>:["SKU","Quantity","Version"].map((name,i)=><label key={name}>{name}<select value={cols[i]} onChange={e=>map(cols.map((n,j)=>j===i?Number(e.target.value):n))}><option value={-1}>Choose column</option>{sheet.headers.map((h,j)=><option key={j} value={j}>{h} · {sheet.rows[0][j]}</option>)}</select></label>)}
    {!valid&&<p>Choose distinct columns or select corrected lines. Each needs a SKU, integer quantity and numeric version.</p>}
    <button className="btn btn-primary" disabled={!valid} onClick={()=>approve(new Blob(["sku,quantity,version\n",mapped.map(row=>row.join(",")).join("\n")],{type:"text/csv"}))}>Approve and upload {mapped.length} rows</button></div>;
}
