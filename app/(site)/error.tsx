"use client";
import Link from "next/link";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 text-center">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">This page didn&apos;t load</h1>
        <p className="mt-3 text-muted-foreground">Something went wrong on our side. Try again, or go back home.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="rounded-full bg-gradient-primary px-5 py-2 font-semibold text-primary-foreground shadow-glow">Try again</button>
          <Link href="/" className="rounded-full border bg-card px-5 py-2 font-semibold">Go home</Link>
        </div>
      </div>
    </div>
  );
}
