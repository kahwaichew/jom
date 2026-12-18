import screens from "./splash-screens.json";

/**
 * iOS launch screens (apple-touch-startup-image). iOS shows one only when its
 * pixel size matches the device exactly, hence one per screen size.
 * The PNGs are drawn by scripts/generate-splash.mjs.
 */
export const appleStartupImages = screens.map(({ width, height, ratio }) => ({
  url: `/splash/splash-${width * ratio}x${height * ratio}.png`,
  media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`,
}));
