// The top-level areas an admin needs every day. Client-specific work lives inside
// /admin/clients/[id]; the QA queue and the video list cover every client (owner, 2 Dec 2026).
export const ADMIN_NAV = [
  { href: "/admin", label: "Dashboard", about: "See what needs attention across all clients." },
  { href: "/admin/clients", label: "Clients", about: "Open a client workspace and manage their content." },
  { href: "/admin/broll", label: "Choose B-roll", about: "Pick the stock clips for template videos before the edit." },
  { href: "/admin/qa", label: "QA queue", about: "Videos waiting for your check." },
  { href: "/admin/videos", label: "Videos", about: "Every video and how far it is." },
  { href: "/admin/upload", label: "Upload & Edit", about: "Upload a recording and download it edited." },
  { href: "/admin/jobs", label: "Jobs", about: "See background work that is processing or failed." },
  { href: "/admin/settings", label: "Settings", about: "Check providers, environment and safety switches." },
] as const;

// Legacy metadata is kept for the existing technical pages and direct links.
// Page titles and descriptions; some of these pages are also in the menu above.
export const ADMIN_SECTIONS = [
  { href: "/admin/clients", label: "Clients", phase: 2, about: "Add done-for-you clients, brand profiles and monthly plans." },
  { href: "/admin/consents", label: "Consents & twins", phase: 3, about: "Check consent clips, create twins and run likeness tests." },
  { href: "/admin/scripts", label: "Scripts", phase: 2, about: "Read, fix and approve scripts and their QA reports." },
  { href: "/admin/qa", label: "QA queue", phase: 5, about: "Videos waiting for a human check." },
  { href: "/admin/videos", label: "Videos", phase: 3, about: "Every video, its status and its history." },
  { href: "/admin/usage", label: "Usage & spend", phase: 5, about: "Quality metrics, costs and cost per delivered video." },
  { href: "/admin/payments", label: "Payments", phase: 7, about: "Plans, card payments and manual payments." },
  { href: "/admin/settings", label: "Settings", phase: 1, about: "Money-safety switches, setup status and test jobs." },
] as const;

export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export function adminSection(href: AdminSection["href"]): AdminSection {
  const section = ADMIN_SECTIONS.find((item) => item.href === href);
  if (!section) throw new Error(`Unknown admin section: ${href}`);
  return section;
}
