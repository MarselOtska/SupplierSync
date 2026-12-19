import { useEffect, useState } from "react";
import { request } from "@/lib/api";

type Supplier = { name:string; intervalHours:number; lastImport:string|null };
type Entry = { id:string; supplier:string; status:string; created:string; rows:number; rejects:number; pending:number };
type Summary = {
  tenant:string; suppliers:Supplier[]; history:Entry[];
  inventory:{ products:number; units:number; empty:number };
  trend:{ at:string; units:number }[]; mode:string;
};

export function Workspace({supplier,select,onInspect}:{supplier:string;select:(name:string)=>void;onInspect:(id:string)=>void}) {
  const [data,setData]=useState<Summary>();
  const [error,setError]=useState("");
  const [editing,setEditing]=useState(false);
  const [keyEntry,setKeyEntry]=useState(false);
  const [now,setNow]=useState(Date.now);
  const [refresh,update]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function read(){
      try {
        const summary=await request<Summary>("/workspace",{signal:controller.signal});
        if(!controller.signal.aborted){ setNow(Date.now());setData(summary);setError(""); }
      } catch {
        if(!controller.signal.aborted)setError("Workspace unavailable. Check your access key and API connection.");
      }
    }
    void read();
    const timer=setInterval(read,10000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[refresh]);
  const current=data?.suppliers.find(item=>item.name===supplier);
  const peak=Math.max(1,...(data?.trend.map(point=>point.units)??[]));
  const history=data?.history.filter(entry=>supplier==="General"||entry.supplier===supplier);
  return <section className="shell workspace" id="workspace">
    <div className="workspace-head">
      <div><small>Workspace · {data?.tenant??"Connecting"}</small><h2>Inventory overview</h2></div>
      <button className="btn btn-secondary" onClick={()=>setKeyEntry(!keyEntry)}>Switch workspace</button>
    </div>
    {keyEntry && <form onSubmit={async event=>{
      event.preventDefault();
      const token=String(new FormData(event.currentTarget).get("token")).trim();
      const result=await fetch("/api/workspace",{headers:token?{Authorization:"Bearer "+token}:{}});
      if(!result.ok){setError("Access denied. Check the workspace key.");return;}
      sessionStorage.removeItem("suppliersync.recent");
      sessionStorage.setItem("workspaceKey",token);
      location.reload();
    }}>
      <label>Workspace API key<input name="token" type="password" autoComplete="off" placeholder="Leave blank for the demo"/></label>
      <button className="btn btn-primary">Connect</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {data && <>
      <div className="totals">{Object.entries({"Catalog SKUs":data.inventory.products,"Units in stock":data.inventory.units,"Out of stock":data.inventory.empty}).map(([label,count])=><div key={label}><small>{label}</small><strong>{count.toLocaleString()}</strong></div>)}
        <div><small>Units after each import</small><div className="trend">{data.trend.length?data.trend.map(point=><i key={point.at} title={new Date(point.at).toLocaleString()+" · "+point.units+" units"} style={{height:Math.max(3,point.units*100/peak)+"%"}}/>):"Awaiting data"}</div></div>
      </div>
      <div className="workspace-head">
        <label>Supplier <select value={supplier} onChange={event=>{select(event.target.value);setEditing(false);}}>
          <option value="General">All suppliers</option>{data.suppliers.map(s=><option key={s.name}>{s.name}</option>)}
        </select></label>
        <button className="btn btn-secondary" onClick={()=>setEditing(!editing)}>Manage suppliers</button>
      </div>
      {current && <p>Expected every {current.intervalHours} hours · {!current.lastImport?"Awaiting first feed":now-Date.parse(current.lastImport)>current.intervalHours*3600000?"Overdue":"On schedule"}</p>}
      {editing && <form key={supplier} onSubmit={async event=>{
        event.preventDefault();
        const form=new FormData(event.currentTarget);
        const name=String(form.get("supplier")).trim();
        try {
          await request("/suppliers",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,intervalHours:Number(form.get("hours"))})});
          update(n=>n+1);select(name);setEditing(false);
        } catch {setError("Could not save supplier. Check the name and interval.");}
      }}>
        <label>Supplier name<input required name="supplier" defaultValue={current?.name} maxLength={80}/></label>
        <label>Expected interval in hours<input required type="number" min="1" max="8760" name="hours" defaultValue={current?.intervalHours??24}/></label>
        <button className="btn btn-primary">Save supplier</button>
      </form>}
      <div className="history"><table><caption>Recent imports · {data.mode} storefront</caption>
        <thead><tr>{["Received","Supplier","Status","Rows","Rejected","Pending"].map(title=><th key={title}>{title}</th>)}</tr></thead>
        <tbody>{history?.map(entry=><tr key={entry.id}>
          <td><button onClick={()=>onInspect(entry.id)}>{new Date(entry.created).toLocaleString()}</button></td>
          <td>{entry.supplier}</td><td>{entry.status}</td><td>{entry.rows}</td><td>{entry.rejects}</td><td>{entry.pending}</td>
        </tr>)}</tbody></table>
        {!history?.length && <p>Upload a feed to start your history.</p>}
      </div>
    </>}
  </section>;
}
