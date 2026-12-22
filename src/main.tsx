import { Crayons, Paper } from "crayons.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "crayons.css/styles.css";
import "@fontsource/pangolin/cyrillic-400.css";
import "./styles/base.css";
import "./styles/setup.css";
import "./styles/log.css";
import "./styles/editor.css";

createRoot(document.getElementById("root")!).render(
  <Crayons color="yellow">
    <Paper className="paper">
      <App />
    </Paper>
  </Crayons>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
    // A blocked cache must never prevent the online app from syncing.
  });
}
