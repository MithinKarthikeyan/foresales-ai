/** Assistant conversations, kept in this browser only (localStorage). */
import type { ChatSection } from "@/services/api";

export type ThreadMsg = { id: number; role: "user" | "assistant" | "error"; text: string; at: string; sections?: ChatSection[] | null };
export type Thread = { id: string; title: string; created: string; updated: string; pinned?: boolean; msgs: ThreadMsg[] };

const KEY = "foresales.threads.v1";
export const MAX_THREADS = 40;

export function loadThreads(): Thread[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as Thread[]).filter((t) => t && typeof t.id === "string" && Array.isArray(t.msgs)) : [];
  } catch {
    return [];
  }
}

export function saveThreads(list: Thread[]) {
  // Pinned first, then newest; drop the oldest unpinned ones past the limit.
  const sorted = [...list].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updated.localeCompare(a.updated)).slice(0, MAX_THREADS);
  try { localStorage.setItem(KEY, JSON.stringify(sorted)); } catch { /* full or private mode: keep in memory only */ }
  return sorted;
}

export const threadCount = () => loadThreads().length;

/** Short title from the first question. */
export const titleFrom = (q: string) => {
  const t = q.trim().replace(/\s+/g, " ");
  return t.length > 48 ? `${t.slice(0, 46).trimEnd()}…` : t;
};

export const newThreadId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
