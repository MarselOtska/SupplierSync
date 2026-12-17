import { useEffect, useState } from "react";
import { checkHealth } from "@/lib/api";

/** null while the first check is running. */
export function useHealth() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const r = await checkHealth();
      if (alive) setOk(r);
    };
    run();
    const t = setInterval(run, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return ok;
}
