// Frame format of this film: "9:16" (vertical, Shorts/Reels/TikTok) or "16:9" (landscape, YouTube).
// Every pixel-sized look parameter (ink width, lens blur, card rim, bloom size) is specified for a 1080 px SHORT side
// and scales with min(width, height) / 1080, so both formats and every render scale (0.5 stills, 4/3 = 2K final)
// get the same look. Cameras use a vertical fov: in 9:16 the same fov shows a narrower slice sideways, so frame
// vertical shots tighter on the subject (or raise the fov ~10-15 deg for wides).
export type Format = "9:16" | "16:9";
export const FORMAT = "9:16" as Format; // default 9:16; ganti ke "16:9" untuk YouTube landscape
export const W = FORMAT === "9:16" ? 1080 : 1920;
export const H = FORMAT === "9:16" ? 1920 : 1080;
export const ASPECT = W / H;
/** output px per design px: min(w, h) / 1080 */
export const pxScale = (w: number, h: number) => Math.min(w, h) / 1080;
