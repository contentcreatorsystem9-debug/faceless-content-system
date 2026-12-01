// Light / dark theme for the admin, client portal and login (app/globals.css).
// Light is the default. The choice lives in this browser's localStorage only.

export const THEME_STORAGE_KEY = "creator-tool-admin-theme";

export type Theme = "light" | "dark";

/** Sets the html attribute the CSS reads, and Tailwind's `.dark` class (for dark: variants). */
export function applyTheme(root: HTMLElement, theme: Theme): void {
  root.dataset.adminTheme = theme;
  root.classList.toggle("dark", theme === "dark");
}

/**
 * Runs before the first paint (inline in app/layout.tsx), so a saved dark choice never flashes
 * white. Plain ES5, no imports: it is inlined as text. Any storage error keeps the light default.
 */
export const EARLY_THEME_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})==="dark"?"dark":"light";var r=document.documentElement;r.setAttribute("data-admin-theme",t);if(t==="dark"){r.classList.add("dark")}if(localStorage.getItem(${JSON.stringify("creator-tool-sidebar")})==="collapsed"){r.setAttribute("data-sidebar","collapsed")}}catch(e){}})();`;

/**
 * Sidebar open or closed (admin + client portal), saved in this browser like the theme. The
 * early script above sets html[data-sidebar="collapsed"] before the first paint; app/globals.css
 * turns the sidebar into an icon rail on wide screens and hides the menu strip on phones.
 */
export const SIDEBAR_STORAGE_KEY = "creator-tool-sidebar";
