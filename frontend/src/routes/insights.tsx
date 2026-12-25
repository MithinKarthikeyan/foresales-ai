import { createFileRoute } from "@tanstack/react-router";
import { DatasetGuard } from "@/components/foresales/workspace";
import { AiWorkspace } from "./analyst";

export const Route = createFileRoute("/insights")({
  head: () => ({ meta: [{ title: "AI insights — ForeSales" }, { name: "description", content: "Business insights written from your computed sales statistics." }] }),
  component: () => <DatasetGuard>{(id) => <AiWorkspace id={id} initialTab="insights" />}</DatasetGuard>,
});
