import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Logo />
      <h1 className="mt-8 text-5xl font-bold tracking-tight">404</h1>
      <p className="mt-3 text-lg text-foreground/60">
        This page doesn&apos;t exist — or maybe it moved.
      </p>
      <div className="mt-8 flex gap-3">
        <Link
          href="/dashboard"
          className="rounded-full bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90"
        >
          Go to dashboard
        </Link>
        <Link
          href="/"
          className="rounded-full border border-white/10 px-5 py-2.5 text-sm font-medium text-foreground/70 transition-colors hover:bg-white/5 hover:text-foreground"
        >
          Home
        </Link>
      </div>
    </main>
  );
}
