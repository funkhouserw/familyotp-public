/**
 * Native font names. App.tsx loads the files from inside the app before anything is drawn, so no network is needed.
 * They are fixed-weight cuts of Gabarito under the SIL Open Font License. `fontLicense.ts` has the text the app must carry.
 * If they ever fail to load, phones draw the system font.
 */
export const FONT_BODY: string | undefined = "Gabarito-Medium";
export const FONT_DISPLAY: string | undefined = "Gabarito-ExtraBold";
/** When the real cut is missing, ask the system font for weight instead. */
export const FALLBACK_WEIGHT: boolean = false;
