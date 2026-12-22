import { useRef, useState } from "react";
import { FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

const OK = [".csv", ".xlsx", ".xls"];
const MAX_MB = 100;   // the server enforces its own (configurable) limit too

export function Dropzone({ busy, onFile, onReject, className }: { busy: boolean; onFile: (f: File) => void; onReject: (msg: string, kind: "unsupported" | "error") => void; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (file: File | undefined) => {
    if (!file) return;
    const dot = file.name.lastIndexOf(".");
    const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
    if (!OK.includes(ext)) return onReject(`"${file.name}" is an unsupported file type. Please upload a .csv, .xlsx or .xls file.`, "unsupported");
    if (file.size === 0) return onReject(`"${file.name}" is empty. Please choose a file that contains sales data.`, "error");
    if (file.size > MAX_MB * 1e6) return onReject(`"${file.name}" is ${(file.size / 1e6).toFixed(0)} MB. The limit is ${MAX_MB} MB.`, "error");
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
      className={cn(
        "glass-well group relative flex cursor-pointer flex-col items-center justify-center gap-4 overflow-hidden rounded-[22px] border-dashed px-6 py-14 text-center outline-none transition-all duration-300 focus-visible:ring-2 focus-visible:ring-ring md:py-16",
        over
          ? "scale-[1.01] border-ember bg-primary/12 shadow-lift"
          : "hover:border-[var(--glass-border-strong)] hover:bg-[var(--glass-pill-hover)]",
        busy && "pointer-events-none opacity-85",
        className,
      )}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,rgb(34_197_94/0.14),transparent_70%)] opacity-60 transition-opacity duration-300 group-hover:opacity-100" />
      <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="sr-only" tabIndex={-1} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      <div className={cn("relative z-10 grid h-16 w-16 place-items-center rounded-2xl bg-fire shadow-lift transition-transform duration-300", over ? "-translate-y-1.5 scale-105" : "group-hover:-translate-y-1")}>
        {busy ? <Loader2 className="h-7 w-7 animate-spin text-white" aria-hidden /> : <UploadCloud className="h-7 w-7 text-white" aria-hidden />}
      </div>
      <div className="relative z-10">
        <p className="font-display text-[20px] font-semibold tracking-[-0.02em] text-foreground">
          {busy ? "Reading and analysing your file…" : over ? "Drop your file to upload" : "Drag and drop your sales file here"}
        </p>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {busy ? "Detecting columns, checking quality and preparing your dashboard" : "or click anywhere in this box to browse your computer"}
        </p>
      </div>
      <div className="glass-pill relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-muted-foreground">
        <FileSpreadsheet className="h-3.5 w-3.5 text-ember" aria-hidden /> CSV · XLSX · XLS · up to {MAX_MB} MB
      </div>
    </div>
  );
}
