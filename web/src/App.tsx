import { useCallback, useState } from "react";
import { Closing } from "@/components/Closing";
import { GlassDefs } from "@/components/GlassDefs";
import { FailureChapter } from "@/components/FailureChapter";
import { Header } from "@/components/Header";
import { Workspace } from "@/components/Workspace";
import { StatusSection } from "@/components/StatusSection";
import { UploadSection } from "@/components/UploadSection";
import { TooltipProvider } from "@/components/ui/skiper-ui/skiper101";
import { useHealth } from "@/hooks/useHealth";
import { useImportStatus } from "@/hooks/useImportStatus";
import { loadRecent, saveRecent, type RecentImport } from "@/lib/recent";

export default function App() {
  const [supplier, selectSupplier] = useState("General");
  const apiOk = useHealth();
  const [recent, setRecent] = useState<RecentImport[]>(loadRecent);
  const [activeId, setActiveId] = useState<string | null>(() => loadRecent()[0]?.id ?? null);
  const { status, error, samples } = useImportStatus(activeId);

  const onUploaded = useCallback((id: string, label: string) => {
    setRecent((prev) => {
      const next = [{ id, label, at: Date.now() }, ...prev.filter((r) => r.id !== id)].slice(0, 6);
      saveRecent(next);
      return next;
    });
    setActiveId(id);
    document.getElementById("status")?.scrollIntoView({ behavior: "smooth" });
  }, []);

  return (
    <TooltipProvider delayDuration={150}>
      <GlassDefs />
      <Header apiOk={apiOk} />
      <main>
        <Workspace supplier={supplier} select={selectSupplier} onInspect={id=>{
          setActiveId(id);
          document.getElementById("status")?.scrollIntoView();
        }}/>
        <UploadSection supplier={supplier} onUploaded={onUploaded} />
        <StatusSection live={status} error={error} recent={recent} activeId={activeId} onSelect={setActiveId} />
        <FailureChapter activeId={activeId} live={status} samples={samples} />
        <Closing activeId={activeId} />
      </main>
    </TooltipProvider>
  );
}
