// Where the app (the faceless content system) lives. The landing site only links to it.
// Set NEXT_PUBLIC_APP_URL in the hosting settings when the app gets its own domain.
export const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "https://faceless-content-system-lime.vercel.app").replace(/\/$/, "");
export const appLoginUrl = `${appUrl}/login`;
