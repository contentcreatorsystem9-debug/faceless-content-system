import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 text-center">
      <div>
        <h1 className="text-7xl font-bold">404</h1>
        <p className="mt-3 text-muted-foreground">Page not found</p>
        <Link href="/" className="mt-6 inline-flex rounded-full bg-primary px-5 py-2 font-semibold text-primary-foreground">Go home</Link>
      </div>
    </div>
  );
}
