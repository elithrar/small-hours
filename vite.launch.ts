import type { Plugin } from "vite";

// iOS picks a launch image by display size in points, scale and orientation.
// Build these from the same drawing as the app. Only a matching screen needs it.
const displays: [number, number, number][] = [
  // iPhone
  [320, 568, 2],
  [375, 667, 2],
  [414, 736, 3],
  [360, 780, 3],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 2],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
  // iPad
  [744, 1133, 2],
  [768, 1024, 2],
  [810, 1080, 2],
  [820, 1180, 2],
  [834, 1112, 2],
  [834, 1194, 2],
  [834, 1210, 2],
  [1024, 1366, 2],
  [1032, 1376, 2],
];

export function appleLaunchScreens(): Plugin {
  const screens = displays.flatMap(([w, h, scale]) =>
    ["portrait", "landscape"].map((orientation) => {
      const width = (orientation === "portrait" ? w : h) * scale;
      const height = (orientation === "portrait" ? h : w) * scale;
      const media = `screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: ${orientation})`;
      return { width, height, scale, media, fileName: `launch/${width}x${height}.png` };
    }),
  );
  return {
    name: "small-hours:apple-launch",
    apply: "build",
    enforce: "post",
    transformIndexHtml() {
      return screens.map(({ media, fileName }) => ({
        tag: "link",
        injectTo: "head",
        attrs: { rel: "apple-touch-startup-image", media, href: "/" + fileName },
      }));
    },
    async generateBundle(_, bundle) {
      if (!bundle["index.html"]) return;
      const { default: sharp } = await import("sharp");
      const background = "#fffaf0";
      await Promise.all(
        screens.map(async ({ width, height, scale, fileName }) => {
          const size = 112 * scale;
          const left = Math.floor((width - size) / 2),
            top = Math.floor((height - size) / 2);
          const source = await sharp("src/art/dawn.webp")
            .resize(size)
            .flatten({ background })
            .extend({
              top,
              left,
              right: width - size - left,
              bottom: height - size - top,
              background,
            })
            .png({ compressionLevel: 8 })
            .toBuffer();
          this.emitFile({ type: "asset", fileName, source });
        }),
      );
    },
  };
}
