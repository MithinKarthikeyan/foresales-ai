import { useRef, useState } from "react";
import { FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

const OK = [".csv", ".xlsx", ".xls"];
const MAX_MB = 100;   // the server enforces its own (configurable) limit too

export function Dropzone({ busy, onFile, onReject }: { busy: boolean; onFile: (f: File) => void; onReject: (msg: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!OK.includes(ext)) return onReject(`"${file.name}" is not supported. Please upload a .csv, .xlsx or .xls file.`);
    if (file.size === 0) return onReject("That file is empty.");
    if (file.size > MAX_MB * 1e6) return onReject(`That file is ${(file.size / 1e6).toFixed(0)} MB. The limit is ${MAX_MB} MB.`);
    onFile(file);
  };

  return (
    <div
      role="button" tabIndex={0} aria-label="Upload a sales file: drop it here or press Enter to browse"
      onClick={() => !busy && input.current?.click()}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !busy) { e.preventDefault(); input.current?.click(); } }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) take(e.dataTransfer.files[0]); }}
      className={cn("group relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center outline-none transition-all focus-visible:ring-2 focus-visible:ring-ring",
        over ? "scale-[1.01] border-primary bg-primary/10 shadow-glow" : "border-glass-border bg-glass hover:border-primary/50 hover:bg-accent/40", busy && "pointer-events-none opacity-80")}>
      <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="sr-only" tabIndex={-1} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      <div className={cn("grid h-14 w-14 place-items-center rounded-2xl bg-fire shadow-glow transition-transform", over && "-translate-y-1 scale-110")}>
        {busy ? <Loader2 className="h-6 w-6 animate-spin text-primary-foreground" /> : <UploadCloud className="h-6 w-6 text-primary-foreground" />}
      </div>
      <div>
        <p className="text-base font-medium">{busy ? "Reading and analysing your file…" : over ? "Drop it to upload" : "Drag and drop your sales file here"}</p>
        <p className="mt-1 text-sm text-muted-foreground">{busy ? "Detecting columns and checking data quality" : "or click to browse"}</p>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><FileSpreadsheet className="h-3.5 w-3.5" /> CSV, XLSX or XLS · up to {MAX_MB} MB</div>
    </div>
  );
}
