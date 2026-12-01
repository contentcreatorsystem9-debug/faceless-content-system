"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type WorkspaceTab = { href: string; label: string; exact?: boolean; badge?: number };

/**
 * Admin → client workspace tabs: the open tab is underlined in the theme colour, and on a phone
 * the strip scrolls so the open tab is in view.
 */
export function WorkspaceTabs({ tabs, label }: { tabs: WorkspaceTab[]; label: string }) {
  const pathname = usePathname();
  const active = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);
  return (
    <nav aria-label={label} className="-mb-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 border-b">
        {tabs.map((tab) => {
          const on = tab.exact ? pathname === tab.href : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                ref={on ? active : undefined}
                href={tab.href}
                aria-current={on ? "page" : undefined}
                className={
                  on
                    ? "border-primary text-foreground inline-flex border-b-2 px-3 py-2 text-sm font-medium"
                    : "text-muted-foreground hover:text-foreground inline-flex border-b-2 border-transparent px-3 py-2 text-sm hover:border-foreground/30"
                }
              >
                {tab.label}
                {tab.badge ? (
                  <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-[11px] leading-5 font-semibold text-white" aria-label={`${tab.badge} open`}>
                    {tab.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
