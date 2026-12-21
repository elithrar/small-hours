// After npm run build, run node scripts/social.mjs with Playwright Chromium installed.
// Use the real Sky and Wordmark so the card follows changes to the welcome screen.
import { chromium } from "@playwright/test";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 600, height: 315 },
      deviceScaleFactor: 2,
      serviceWorkers: "block",
    });
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator(".welcome h1 .wordmark").waitFor();
    await page.addStyleTag({
      // Leave the lettering inside the central square for narrow link previews.
      content: `
        .welcome { padding: 0 0 10px; }
        .welcome > :not(.sky, h1) { display: none; }
        .welcome h1 { width: 300px; margin-top: 4px; }
        .sky { width: 420px; }
        .sky .sky-star { font-size: 44px; }
        .sky .sky-sparkle { font-size: 38px; }
        .sky .sky-blue, .sky .sky-dot { font-size: 24px; }
      `,
    });
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    await page.screenshot({ path: "public/social.jpg", quality: 94, animations: "disabled" });
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
