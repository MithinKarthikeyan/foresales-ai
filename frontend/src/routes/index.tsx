import { createFileRoute } from "@tanstack/react-router";
import { UploadLanding } from "@/components/foresales/UploadLanding";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ForeSales — Upload your sales data" },
      {
        name: "description",
        content: "Upload your sales data and get instant insights, forecasts, and AI analytics.",
      },
      { property: "og:title", content: "ForeSales — Upload your sales data" },
      {
        property: "og:description",
        content: "Upload your sales data and get instant insights.",
      },
    ],
  }),
  component: UploadLanding,
});
