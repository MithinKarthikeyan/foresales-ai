import { createFileRoute } from "@tanstack/react-router";
import { UploadLanding } from "@/components/foresales/UploadLanding";

export const Route = createFileRoute("/upload")({
  head: () => ({
    meta: [
      { title: "Upload data — ForeSales" },
      {
        name: "description",
        content: "Upload any sales CSV or Excel file and get instant analytics, AI insights, forecasts and reports.",
      },
    ],
  }),
  component: UploadLanding,
});
