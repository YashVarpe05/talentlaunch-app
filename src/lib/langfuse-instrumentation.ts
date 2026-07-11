import "server-only";

import { LangfuseSpanProcessor } from "@langfuse/otel";
import { setLangfuseTracerProvider } from "@langfuse/tracing";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { sanitizeTelemetry } from "./telemetry-privacy";

const state = globalThis as typeof globalThis & { __talentlaunchLangfuseProvider?: NodeTracerProvider };

export function registerLangfuse(): void {
  if (state.__talentlaunchLangfuseProvider || !process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return;

  const provider = new NodeTracerProvider({
    spanProcessors: [
      new LangfuseSpanProcessor({
        exportMode: "immediate",
        mediaUploadEnabled: false,
        mask: ({ data }) => sanitizeTelemetry(data),
        shouldExportSpan: ({ otelSpan }) => otelSpan.name.startsWith("talentlaunch.ai."),
      }),
    ],
  });
  setLangfuseTracerProvider(provider);
  state.__talentlaunchLangfuseProvider = provider;
}
