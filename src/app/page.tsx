import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { Logo } from "@/components/logo";
import { PoweredByDorkLab } from "@/components/powered-by-dorklab";

export default async function Home() {
  const { userId } = await auth();
  const signedIn = Boolean(userId);

  return (
    <main className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-3 text-sm">
          {signedIn ? (
            <Link
              href="/dashboard"
              className="rounded-full bg-white px-4 py-2 font-medium text-black hover:bg-white/90"
            >
              Go to dashboard
            </Link>
          ) : (
            <>
              <SignInButton mode="modal">
                <button className="rounded-full px-4 py-2 text-foreground/70 hover:text-foreground">
                  Sign in
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button className="rounded-full bg-white px-4 py-2 font-medium text-black hover:bg-white/90">
                  Get started
                </button>
              </SignUpButton>
            </>
          )}
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-6 text-center">
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-xs text-brand-light">
          Talent Launch · App
        </span>
        <h1 className="mt-6 text-4xl font-semibold tracking-tight md:text-5xl">
          Your profile, recruiter-ready.
        </h1>
        <p className="mt-5 max-w-md text-foreground/60">
          Optimize your resume, LinkedIn and GitHub against any job description —
          all in one place.
        </p>
        <div className="mt-8">
          {signedIn ? (
            <Link
              href="/dashboard"
              className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90"
            >
              Open dashboard
            </Link>
          ) : (
            <SignUpButton mode="modal">
              <button className="rounded-full bg-brand px-6 py-3 font-medium text-white hover:bg-brand/90">
                Create your account
              </button>
            </SignUpButton>
          )}
        </div>
        <PoweredByDorkLab align="center" className="mt-10" />
      </section>
    </main>
  );
}
