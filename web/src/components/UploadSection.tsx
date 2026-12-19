import {inspect} from "@/lib/inspect";
import { Review } from "./Review";
import { useCallback, useId, useRef, useState } from "react";
import { Check, FileUp, LoaderCircle, TriangleAlert } from "lucide-react";
import { SectionLead } from "@/components/SectionLead";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/skiper-ui/skiper101";
import { createImport, finalizeImport, uploadToPresignedUrl } from "@/lib/api";
import { countDataRows, downloadText, HEADER, sampleCsv } from "@/lib/csv";

type Phase = "idle" | "creating" | "uploading" | "finalizing" | "done" | "error";
const STEPS: { phase: Phase; label: string }[] = [
  { phase: "creating", label: "Create the import" },
  { phase: "uploading", label: "Upload to storage" },
  { phase: "finalizing", label: "Verify and queue" },
];
const SIZES = [1000, 5000, 20000];

export function UploadSection({ supplier,onUploaded }: { supplier:string; onUploaded: (id: string, label: string) => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [failedAt, setFailedAt] = useState<Phase | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ file: File; rows: number | null; headerOk: boolean } | null>(null);
  const [size, setSize] = useState(1000);
  const [dragging, setDragging] = useState(false);
  const [lastBadLine, setLastBadLine] = useState<number | null>(null);
  const phaseRef = useRef<Phase>("idle");
  const inputId = useId();
  const groupName = useId();

  const busy = phase === "creating" || phase === "uploading" || phase === "finalizing";
  const move = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const send = useCallback(
    async (blob: Blob, label: string) => {
      setError(null);
      setFailedAt(null);
      setProgress(0);
      move("creating");
      try {
        const target = await createImport(supplier);
        move("uploading");
        await uploadToPresignedUrl(target.uploadUrl, blob, setProgress);
        move("finalizing");
        await finalizeImport(target.id);
        move("done");
        onUploaded(target.id, label);
      } catch (e) {
        setFailedAt(phaseRef.current);
        move("error");
        setError(e instanceof Error ? e.message : "The upload failed.");
      }
    },
    [onUploaded,supplier],
  );

  const revision=useRef(0);
  const [sheet,setSheet]=useState<{file:File,result:Awaited<ReturnType<typeof inspect>>}|null>(null);
  const choose = async (file: File | undefined) => {
    if (!file||busy) return;
    const id=++revision.current;
    setPicked(null); setSheet(null); setError(null); move("idle");
    try {
      const pdf=/\.pdf$/i.test(file.name);
      const counted=pdf||/\.(xlsx|json)$/i.test(file.name)?null:await countDataRows(file);
      if(pdf||counted?.headerOk===false){
        const result=await inspect(file);
        if(id===revision.current)setSheet({file,result});
      }else if(id===revision.current)setPicked({file,rows:counted?.rows??null,headerOk:true});
    }catch(e){if(id===revision.current){move("error");setError(e instanceof Error?e.message:"Cannot read file");}}
  };

  const generate = () => {
    const { text, badLine } = sampleCsv(size);
    setLastBadLine(badLine);
    void send(new Blob([text], { type: "text/csv" }), `Sample, ${size.toLocaleString("en-US")} rows`);
  };

  return (
    <section className="shell pt-[72px]">
      <SectionLead
        id="upload"
        eyebrow="01 / Upload"
        title="Hand over a feed."
        fade="The API never sees the file."
      >
        The browser asks for a ten-minute upload URL, sends the CSV straight to storage, then asks the API to verify
        and queue it.
      </SectionLead>

      <div className="mt-10 grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <label
            htmlFor={inputId}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void choose(e.dataTransfer.files[0]);
            }}
            className={`liquid liquid-refract flex min-h-[260px] cursor-pointer flex-col justify-between p-8 outline-offset-2 transition-[background-color,box-shadow] duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus-blue ${
              dragging ? "bg-white shadow-[0_0_0_2px_#4575cd]" : "hover:bg-white/70"
            }`}
          >
            <input
              id={inputId}
              type="file"
              accept=".pdf,.csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              disabled={busy}
              onChange={(e) => void choose(e.target.files?.[0])}
            />
            <FileUp className="size-6 text-dot-blue" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <p className="text-[16px] font-medium leading-[1.25] tracking-[-0.01em] text-navy">
                {picked ? picked.file.name : "Drop a CSV, Excel, PDF or JSON file here, or choose one"}
              </p>
              <p className="t-small mt-2 text-navy/60">
                {picked
                  ? `${(picked.file.size / 1024).toFixed(picked.file.size > 10240 ? 0 : 1)} KB${
                      picked.rows !== null ? `, ${picked.rows.toLocaleString("en-US")} data rows counted in this browser` : ""
                    }`
                  : `CSV, Excel (first sheet) or JSON, with columns ${HEADER}. Rows that fail validation go to a reject report instead of blocking the import.`}
              </p>
              {picked && !picked.headerOk ? (
                <p className="t-small mt-2 flex items-center gap-1.5 text-warn">
                  <TriangleAlert className="size-4" aria-hidden="true" />
                  The first line is not {HEADER}. The worker may reject every row.
                </p>
              ) : null}
            </div>
          </label>
          {sheet&&!busy&&<Review sheet={sheet.result} approve={blob=>{setSheet(null);void send(blob,sheet.file.name);}}/>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!picked || busy}
              onClick={() => {
                if (!picked) return;
                setLastBadLine(null);
                void send(picked.file, picked.file.name);
              }}
            >
              Upload this file
            </button>
          </div>
        </div>

        <div className="catalog-card flex flex-col justify-between gap-6 p-8 lg:col-span-5">
          <div>
            <h3 className="text-[16px] font-medium leading-[1.25] tracking-[-0.01em] text-navy">No CSV at hand?</h3>
            <p className="t-small mt-2 text-navy/60">
              Generate a valid feed with one malformed row in the middle and send it straight away.
            </p>
            <fieldset className="mt-5" disabled={busy}>
              <legend className="t-caption text-muted-ink">Rows in the feed</legend>
              <div className="mt-2 flex gap-2">
                {SIZES.map((n) => (
                  <label key={n} className="flex-1">
                    <input
                      type="radio"
                      name={groupName}
                      className="peer sr-only"
                      checked={size === n}
                      onChange={() => setSize(n)}
                    />
                    <span className="flex h-9 cursor-pointer items-center justify-center rounded-lg text-[14px] font-medium text-control-ink shadow-[0_0_0_1px_rgba(87,90,100,0.12)] transition-[background-color,box-shadow] duration-200 hover:bg-white peer-checked:bg-navy peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus-blue">
                      {n.toLocaleString("en-US")}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={generate}>
              Generate and upload
            </button>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => downloadText(`suppliersync-sample-${size}.csv`, sampleCsv(size).text)}
                >
                  Download the file
                </button>
              </TooltipTrigger>
              <TooltipContent>Saves the same kind of feed so you can upload it yourself.</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      <div className="mt-5" aria-live="polite">
        {phase !== "idle" ? (
          <ol className="catalog-card grid gap-4 p-5 sm:grid-cols-3" aria-label="Upload progress">
            {STEPS.map((step, i) => {
              const current = STEPS.findIndex((s) => s.phase === (phase === "error" ? failedAt : phase));
              const done = phase === "done" || i < current;
              const active = i === current && phase !== "done" && phase !== "error";
              const failed = phase === "error" && i === current;
              return (
                <li key={step.phase} className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${
                      failed ? "bg-warn text-white" : done ? "bg-proof-green text-white" : active ? "bg-dot-blue text-white" : "bg-navy/10 text-navy/40"
                    }`}
                  >
                    {failed ? (
                      <TriangleAlert className="size-3" aria-hidden="true" />
                    ) : done ? (
                      <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
                    ) : active ? (
                      <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <span className="text-[11px] leading-none">{i + 1}</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="t-small block font-medium text-navy">{step.label}</span>
                    {step.phase === "uploading" && (active || done) ? (
                      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-navy/10">
                        <span
                          className="block h-full rounded-full bg-dot-blue transition-[width] duration-200"
                          style={{ width: `${Math.round((done ? 1 : progress) * 100)}%` }}
                        />
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ol>
        ) : null}
        {phase === "done" ? (
          <p className="t-small mt-3 text-navy/70">
            Queued.{" "}
            {lastBadLine !== null
              ? `The sample's malformed row is on line ${lastBadLine}, so expect one entry in the reject report.`
              : "Follow it in the status section below."}
          </p>
        ) : null}
        {phase === "error" && error ? (
          <p role="alert" className="t-small mt-3 flex items-start gap-2 text-warn">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
