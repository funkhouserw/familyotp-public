// @ts-ignore vite asset url
import medium from "../../assets/fonts/Gabarito-Medium.ttf?url";
// @ts-ignore vite asset url
import extraBold from "../../assets/fonts/Gabarito-ExtraBold.ttf?url";

export const FONT_BODY: string | undefined = "Gabarito-Medium";
export const FONT_DISPLAY: string | undefined = "Gabarito-ExtraBold";
export const FALLBACK_WEIGHT = false;

if (typeof document !== "undefined" && typeof FontFace !== "undefined") {
  for (const [name, url] of [["Gabarito-Medium", medium], ["Gabarito-ExtraBold", extraBold]]) {
    new FontFace(name, `url(${url})`)
      .load()
      .then((f) => (document.fonts as unknown as { add(f: FontFace): void }).add(f))
      .catch(() => undefined);
  }
}
