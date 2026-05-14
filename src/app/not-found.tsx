import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center px-4 text-center">
      <div className="text-6xl mb-6">🎊</div>
      <h1 className="font-display text-4xl font-bold text-text mb-3">Page not found</h1>
      <p className="text-text-muted mb-8 max-w-sm">
        The page you&apos;re looking for doesn&apos;t exist. It may have been moved or the event link may have expired.
      </p>
      <Link href="/" className="btn-primary">
        Back to home
      </Link>
    </div>
  );
}
