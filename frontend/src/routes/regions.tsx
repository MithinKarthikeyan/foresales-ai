import { createFileRoute } from "@tanstack/react-router";
import { DatasetGuard } from "@/components/foresales/workspace";
import { BreakdownView } from "./products";

export const Route = createFileRoute("/regions")({
  head: () => ({ meta: [{ title: "Regions — ForeSales" }, { name: "description", content: "Regional breakdown from your uploaded sales dataset." }] }),
  component: () => <DatasetGuard>{(id) => <BreakdownView id={id} initialTab="regions" />}</DatasetGuard>,
});
