import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { appleLaunchScreens } from "./vite.launch.ts";
import { defineConfig, type Plugin } from "vite";

function offlineShell(): Plugin {
  return {
    name: "small-hours:offline",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = bundle["index.html"];
      if (html?.type !== "asset") return;
      const files = Object.keys(bundle)
        .filter((file) => file.startsWith("assets/") && !file.endsWith(".map"))
        .sort();
      const script = readFileSync("src/sw.js", "utf8");
      const version = createHash("sha256")
        .update(html.source)
        .update(files.join())
        .update(script)
        .digest("hex")
        .slice(0, 16);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: script
          .replace("__CACHE_NAME__", "small-hours-" + version)
          .replace("__STATIC_ASSETS__", JSON.stringify(files.map((file) => "/" + file))),
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  define: {
    "import.meta.env.SOCIAL_IMAGE": JSON.stringify(
      mode === "hosted" ? "https://smallhours.questionable.services/social.jpg" : "/social.jpg",
    ),
  },
  plugins: [react(), cloudflare(), appleLaunchScreens(), offlineShell()],
}));
