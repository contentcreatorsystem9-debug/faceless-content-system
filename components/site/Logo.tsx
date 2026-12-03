"use client";
export function LogoMark({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="tw-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a8ca8" />
          <stop offset="1" stopColor="#4f5d75" />
        </linearGradient>
      </defs>
      <path d="M6 5h20v6h-7v16h-6V11H6z" fill="url(#tw-g)" />
      <circle cx="24" cy="23" r="4" fill="url(#tw-g)" opacity=".75" />
    </svg>
  );
}
