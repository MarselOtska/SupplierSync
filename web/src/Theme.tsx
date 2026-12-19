import { Moon, Sun } from "lucide-react";
import { useState } from "react";

export function Theme() {
  const [dark,toggle]=useState(document.documentElement.dataset.theme==="dark");
  return <button className="theme-switch" aria-label={dark?"Use light theme":"Use dark theme"} onClick={()=>{
    const value=dark?"light":"dark";
    document.documentElement.dataset.theme=value;
    toggle(!dark);
    try { localStorage.setItem("suppliersync.theme",value); } catch { /* Session-only appearance. */ }
  }}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>;
}
