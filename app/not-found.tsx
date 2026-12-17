import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center gap-5 py-24 text-center">
      <p className="text-[11px] uppercase tracking-[0.24em] text-accentText">404</p>
      <h1 className="font-serif text-4xl">This table is empty.</h1>
      <p className="max-w-sm text-muted">The page you’re looking for has moved or never existed.</p>
      <Link href="/" className="rounded-full bg-ink px-6 py-3 text-sm text-canvas">Back to Discover</Link>
    </div>
  );
}
