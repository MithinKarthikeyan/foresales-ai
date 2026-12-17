import { Fragment, type ReactNode } from "react";
import { AlertTriangle, Database, Sparkles } from "lucide-react";
import type { ChatBlock, ChatSection, MetricItem, ValueFormat } from "@/services/api";
import { fmtDate, fmtMoney, fmtNum } from "@/lib/format";
import { cn } from "@/lib/utils";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function fmtValue(value: unknown, format: ValueFormat): string {
  const n = typeof value === "number" ? value : null;
  if (format === "money") return fmtMoney(n);
  if (format === "number") return fmtNum(n);
  if (format === "percent") return n == null ? "—" : `${n.toFixed(2)}%`;
  if (format === "date") return fmtDate(String(value ?? ""));
  return value == null ? "—" : String(value);
}

const SOURCE = {
  analytics: { label: "From your data", icon: Database, cls: "text-ok-ink" },
  ai: { label: "AI-generated", icon: Sparkles, cls: "text-ember" },
  error: { label: "Error", icon: AlertTriangle, cls: "text-danger-ink" },
} as const;

function Metrics({ items }: { items: MetricItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((m) => (
        <div key={m.label} className="rounded-xl border border-glass-border bg-muted px-3 py-2.5">
          <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{m.label}</div>
          <div className="num mt-1 text-base font-semibold">{fmtValue(m.value, m.format)}</div>
          {m.hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{ISO_DATE.test(m.hint) ? fmtDate(m.hint) : m.hint}</div>}
        </div>
      ))}
    </div>
  );
}

function Table({ block }: { block: Extract<ChatBlock, { type: "table" }> }) {
  const numeric = (f: ValueFormat) => f === "money" || f === "number" || f === "percent";
  return (
    <div className="max-h-72 overflow-auto rounded-xl border border-glass-border">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-muted">
          <tr>
            {block.columns.map((c) => (
              <th key={c.key} className={cn("px-3 py-2 font-medium text-muted-foreground", numeric(c.format) ? "text-right" : "text-left")}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, i) => (
            <tr key={i} className="border-t border-border">
              {block.columns.map((c) => (
                <td key={c.key} className={cn("px-3 py-1.5", numeric(c.format) && "num text-right")}>{fmtValue(row[c.key], c.format)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Render **bold** spans. */
function inline(text: string): ReactNode {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : <Fragment key={i}>{part}</Fragment>));
}

/** Paragraphs plus bullet and numbered lists — enough for the model's replies. */
function Text({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    out.push(
      <Tag key={out.length} className={cn("space-y-1 pl-5", list.ordered ? "list-decimal" : "list-disc")}>
        {list.items.map((it, i) => <li key={i}>{inline(it)}</li>)}
      </Tag>,
    );
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const m = line.match(/^(?:([-*•])|(\d+)[.)])\s+(.*)$/);
    if (m) {
      const ordered = !!m[2];
      if (list && list.ordered !== ordered) flush();
      list ??= { ordered, items: [] };
      list.items.push(m[3] ?? "");
    } else {
      flush();
      if (line) out.push(<p key={out.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="space-y-2 text-sm leading-relaxed">{out}</div>;
}

export function ChatAnswer({ sections }: { sections: ChatSection[] }) {
  return (
    <div className="space-y-3">
      {sections.map((s, i) => {
        const src = SOURCE[s.source] ?? SOURCE.analytics;
        return (
          <section key={i} className="animate-in fade-in slide-in-from-bottom-1 rounded-2xl border border-glass-border bg-surface p-4" style={{ animationDelay: `${i * 80}ms`, animationFillMode: "both" }}>
            <header className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold tracking-tight">{s.title}</h3>
              <span className={cn("flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider", src.cls)}>
                <src.icon className="h-3 w-3" />
                {src.label}
              </span>
            </header>
            <div className="space-y-3">
              {s.blocks.map((b, j) =>
                b.type === "metrics" ? <Metrics key={j} items={b.items} />
                : b.type === "table" ? <Table key={j} block={b} />
                : <Text key={j} text={b.text} />,
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
