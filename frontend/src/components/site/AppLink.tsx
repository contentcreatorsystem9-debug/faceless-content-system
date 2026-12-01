"use client";
import NextLink from "next/link";
import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<typeof NextLink>, "href"> & { to: string; params?: Record<string, string> };

/** Keeps the old `to` + `params` style links working with Next.js. */
export function Link({ to, params, ...rest }: Props) {
  let href = to;
  for (const [k, v] of Object.entries(params ?? {})) href = href.replace(`$${k}`, v);
  return <NextLink href={href} {...rest} />;
}
