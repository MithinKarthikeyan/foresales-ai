import { useRef, useState } from "react";
import { FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

const OK = [".csv", ".xlsx", ".xls"];
const MAX_MB = 50;   // matches backend MAX_UPLOAD_MB default (50 MB)

export function Dropzone({ busy, onFile, onReject, className }: { busy: boolean; onFile: (f: File) => void; onReject: (msg: string, kind: "unsupported" | "error") => void; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (file: File | undefined) => {
    if (!file) return;
    const dot = file.name.lastIndexOf(".");
    const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
    if (!OK.includes(ext)) return onReject(`"${file.name}" is an unsupported file type. Please upload a .csv, .xlsx or .xls file.`, "unsupported");
    if (file.size === 0) return onReject(`"${file.name}" is empty. Please choose a file that contains sales data.`, "error");
    if (file.size > MAX_MB * 1024 * 1024) return onReject(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB. The limit is ${MAX_MB} MB.`, "error");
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
        "group relative flex cursor-pointer flex-col items-center justify-center gap-5 overflow-hidden rounded-[20px] border border-dashed border-white/15 bg-white/[0.025] px-6 py-12 text-center outline-none transition-[transform,opacity,border-color,background-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-ring [html.light_&]:border-black/10 [html.light_&]:bg-black/[0.02] md:py-14",
        over
          ? "scale-[1.008] border-ember bg-primary/10 shadow-lift"
          : "hover:border-white/30 hover:bg-white/[0.045] [html.light_&]:hover:border-black/20 [html.light_&]:hover:bg-white/40",
        busy && "pointer-events-none opacity-85",
        className,
      )}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(58%_50%_at_50%_0%,rgb(16_185_129/0.10),transparent_70%)] opacity-70 transition-opacity duration-200 group-hover:opacity-100" />
      <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="sr-only" tabIndex={-1} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      {/* Sculpted 3D floating glass-and-emerald prism keycap */}
      <div className={cn("icon-3d relative z-10 grid h-20 w-20 place-items-center transition-transform duration-200 [perspective:600px]", over ? "-translate-y-1.5 scale-105" : "group-hover:-translate-y-1")}>
        <span aria-hidden className="absolute inset-0 rounded-[24px] border border-white/15 bg-white/[0.04] shadow-[0_14px_30px_-8px_rgb(0_0_0/0.45)] transition-transform duration-200 group-hover:scale-105 [html.light_&]:border-white/95 [html.light_&]:bg-white/75 [html.light_&]:shadow-[0_14px_28px_-10px_rgb(15_23_42/0.16),0_0_0_1px_rgb(15_23_42/0.06)]" />
        <span className="relative grid h-14 w-14 place-items-center rounded-[17px] border border-white/30 bg-fire shadow-[inset_0_2px_1px_rgb(255_255_255/0.45),inset_0_-2.5px_0_rgb(0_0_0/0.25),0_10px_24px_-6px_rgb(16_185_129/0.48)]">
          {busy ? <Loader2 className="h-6 w-6 animate-spin text-white" aria-hidden /> : <UploadCloud className="h-6 w-6 text-white" aria-hidden />}
        </span>
      </div>
      <div className="relative z-10">
        <p className="font-display text-[20px] font-semibold tracking-[-0.025em] text-foreground">
          {busy ? "Reading and analysing your file…" : over ? "Drop your file to upload" : "Drag and drop your sales file here"}
        </p>
        <p className="mt-1.5 text-[14px] text-muted-foreground">
          {busy ? "Detecting columns, checking quality and preparing your dashboard" : "or click anywhere to choose a spreadsheet"}
        </p>
      </div>
      <div className="glass-pill relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-foreground/90">
        <FileSpreadsheet className="h-3.5 w-3.5 text-ember" aria-hidden /> CSV, XLSX or XLS · up to {MAX_MB} MB
      </div>
    </div>
  );
}
