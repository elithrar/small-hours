import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig(({ mode }) => ({
  worker: {
    name: "small-hours",
    compatibilityDate: "2026-12-21",
    entrypoint,
    exports: {
      Household: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      PIN_LIMIT: bindings.rateLimit({ namespace: "21012607", simple: { limit: 10, period: 10 } }),
    },
    assets: {
      // Vite dev ignores _redirects. Loading _headers too would block React's
      // inline refresh script. Built apps only rewrite /h/* via public/_redirects.
      notFoundHandling: mode === "development" ? "single-page-application" : "none",
      runWorkerFirst: ["/api/*"],
    },
    // Forks deploy to their own workers.dev address by default.
    domains: mode === "hosted" ? ["smallhours.questionable.services"] : [],
    workersDev: mode !== "hosted",
    previewUrls: false,
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: false },
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
  },
}));
