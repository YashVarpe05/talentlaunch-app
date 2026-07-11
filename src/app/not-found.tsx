import Link from "next/link";
import { Logo } from "@/components/logo";
import { ArrowLeft, Home } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <Logo />
      <h1 className="mt-8 text-5xl font-bold tracking-tight">404</h1>
      <p className="mt-3 text-lg text-muted">
        This page doesn&apos;t exist or may have moved.
      </p>
      <div className="mt-8 flex gap-3">
        <Link
          href="/dashboard"
          className={buttonStyles({ variant: "primary", size: "lg" })}
        >
          <ArrowLeft className="h-4 w-4" />Go to dashboard
        </Link>
        <Link
          href="/"
          className={buttonStyles({ size: "lg" })}
        >
          <Home className="h-4 w-4" />Home
        </Link>
      </div>
    </main>
  );
}
