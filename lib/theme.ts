export const THEMES = [
  { id: "premiere", name: "Premiere", note: "Dark" },
  { id: "matinee", name: "Matinee", note: "Light" },
  { id: "noir", name: "Noir", note: "Black and white" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_STORAGE_KEY = "marquee-theme";

// Runs in <head> before first paint. Saved choice wins; otherwise follow the system:
// light system -> Matinee, anything else -> Premiere. A fixed string with no user input;
// it runs under the per-request CSP nonce.
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="premiere"&&t!=="matinee"&&t!=="noir"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"matinee":"premiere"}d.setAttribute("data-theme",t)}catch(e){}})()`;

export function isThemeId(v: unknown): v is ThemeId {
  return v === "premiere" || v === "matinee" || v === "noir";
}
