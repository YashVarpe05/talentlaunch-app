"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarCheck2, Check, Clock3, ExternalLink, FileCheck2, ShieldCheck, UserRoundCheck } from "lucide-react";

import { Alert } from "@/components/ui/feedback";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/form";
import type { CareerGuidanceBooking, CareerGuidanceFocus } from "@/lib/career-guidance";
import type { CareerLaunchState } from "@/lib/career-launch";
import { loadRazorpayCheckout } from "@/lib/razorpay-client";
import { useAuthenticatedFetch } from "@/lib/use-authenticated-fetch";

const focusOptions: { id: CareerGuidanceFocus; label: string }[] = [
  { id: "resume", label: "Resume" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "github", label: "GitHub" },
  { id: "career_path", label: "Career direction" },
  { id: "learning_roadmap", label: "Learning roadmap" },
];

export function CareerGuidanceCheckout({ pricing, booking, bookingUrl, profile }: {
  pricing: { amount: number; currency: string; active: boolean };
  booking: CareerGuidanceBooking | null;
  bookingUrl: string | null;
  profile: CareerLaunchState;
}) {
  const router = useRouter();
  const { authenticatedFetch } = useAuthenticatedFetch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [focusAreas, setFocusAreas] = useState<CareerGuidanceFocus[]>(["resume", "linkedin", "career_path"]);
  const amount = useMemo(() => new Intl.NumberFormat("en-IN", { style: "currency", currency: pricing.currency, maximumFractionDigits: 0 }).format(pricing.amount / 100), [pricing]);
  const activeBooking = booking && !["payment_pending", "cancelled", "refunded"].includes(booking.status);

  async function checkout(formData: FormData) {
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType: "career_call",
          intake: {
            targetRole: String(formData.get("targetRole") ?? ""),
            experienceLevel: String(formData.get("experienceLevel") ?? ""),
            focusAreas,
            currentChallenge: String(formData.get("currentChallenge") ?? ""),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
          },
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not start checkout.");
      if (data.mock || data.activated) {
        router.refresh();
        return;
      }
      const loaded = await loadRazorpayCheckout();
      if (!loaded || !window.Razorpay) throw new Error("Could not load the secure payment window.");
      new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: "Talent Launch",
        description: data.itemLabel ?? "Career Launch 1:1",
        theme: { color: "#3d81e3" },
        handler: async (payment) => {
          const verification = await authenticatedFetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payment),
          });
          const result = await verification.json().catch(() => ({}));
          if (!verification.ok && !result.pending) setError(result.error ?? "Payment verification is still pending.");
          router.refresh();
        },
      }).open();
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : "Could not start checkout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="max-w-3xl">
        <p className="text-xs font-medium uppercase text-brand-light">Human guidance</p>
        <h1 className="mt-2 text-3xl font-semibold">Career Launch 1:1</h1>
        <p className="mt-3 text-sm leading-6 text-muted">A focused session with an industry mentor, grounded in your Resume, LinkedIn, GitHub evidence, and career goal.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {activeBooking ? <BookingStatus booking={booking} bookingUrl={bookingUrl} /> : (
            <Card className="p-6">
              <h2 className="text-lg font-semibold">Tell your mentor what you need</h2>
              <p className="mt-1 text-sm text-muted">This becomes the call brief. A Resume is helpful, but not required.</p>
              <form action={checkout} className="mt-6 space-y-5">
                <div><Label htmlFor="guidance-role">Target role or career direction</Label><Input id="guidance-role" name="targetRole" placeholder="Frontend Developer, Data Analyst, exploring tech..." required minLength={2} maxLength={120} /></div>
                <div><Label htmlFor="guidance-level">Experience level</Label><Select id="guidance-level" name="experienceLevel" defaultValue="fresher" required><option value="student">Student</option><option value="fresher">Fresher</option><option value="early_career">Early career</option><option value="experienced">Experienced professional</option></Select></div>
                <fieldset><legend className="text-sm font-medium">What should the session cover?</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{focusOptions.map((option) => <label key={option.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-ui px-3 text-sm text-muted hover:bg-surface-raised"><input type="checkbox" checked={focusAreas.includes(option.id)} onChange={(event) => setFocusAreas((current) => event.target.checked ? [...current, option.id] : current.filter((item) => item !== option.id))} className="h-4 w-4 accent-brand" />{option.label}</label>)}</div></fieldset>
                <div><Label htmlFor="guidance-challenge">What is blocking you right now?</Label><Textarea id="guidance-challenge" name="currentChallenge" placeholder="Describe the decision, application problem, skill gap, or profile issue you want to solve." required minLength={10} maxLength={1000} rows={5} /></div>
                {error && <Alert tone="danger">{error}</Alert>}
                {!pricing.active && <Alert tone="warning">Career guidance bookings are currently paused.</Alert>}
                <Button type="submit" disabled={busy || !pricing.active || focusAreas.length === 0} className="w-full sm:w-auto">{busy ? "Starting checkout..." : `Continue to payment · ${amount}`}<ArrowRight className="h-4 w-4" /></Button>
              </form>
            </Card>
          )}

          <Card className="p-6">
            <h2 className="font-semibold">Your current mentor context</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <ContextItem label="Resume" ready={profile.resume.ready} value={profile.resume.score == null ? null : `${profile.resume.score}/100`} />
              <ContextItem label="LinkedIn" ready={profile.linkedin.ready} value={profile.linkedin.score == null ? null : `${profile.linkedin.score}/100`} />
              <ContextItem label="GitHub" ready={profile.github.connected} value={profile.github.score == null ? null : `${profile.github.score}/100`} />
            </div>
            {!profile.resume.ready && <p className="mt-4 text-xs text-muted">No Resume yet is okay. The session can define the content and structure for your first version.</p>}
          </Card>
        </div>

        <aside className="space-y-4">
          <Card className="border-brand/30 bg-brand/[0.06] p-6">
            <p className="text-sm text-muted">One-time session</p><p className="mt-1 text-3xl font-semibold">{amount}</p>
            <ul className="mt-5 space-y-3 text-sm text-muted">{["40-minute focused video call", "Resume and LinkedIn review", "GitHub and project evidence review", "Career and technology direction", "Prioritized 30-day action plan"].map((item) => <li key={item} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />{item}</li>)}</ul>
          </Card>
          <div className="grid gap-3 text-xs text-muted sm:grid-cols-3 lg:grid-cols-1">
            <TrustItem icon={UserRoundCheck} text="One-on-one industry guidance" />
            <TrustItem icon={ShieldCheck} text="Secure Razorpay checkout" />
            <TrustItem icon={Clock3} text="Choose a time after payment" />
          </div>
          <p className="text-xs leading-5 text-subtle">Guidance is educational and does not guarantee employment, interviews, or placement.</p>
        </aside>
      </div>
    </div>
  );
}

function BookingStatus({ booking, bookingUrl }: { booking: CareerGuidanceBooking; bookingUrl: string | null }) {
  const scheduled = booking.scheduledAt ? new Date(booking.scheduledAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : null;
  return <Card className="border-success/30 bg-success/[0.05] p-6"><CalendarCheck2 className="h-7 w-7 text-success" /><p className="mt-4 text-xs font-medium uppercase text-success">{booking.status === "scheduled" ? "Session scheduled" : booking.status === "completed" ? "Session completed" : "Payment confirmed"}</p><h2 className="mt-1 text-xl font-semibold">{scheduled ? `Your call is on ${scheduled}` : "Choose your call time"}</h2><p className="mt-2 text-sm text-muted">Your intake and available Talent Launch profile evidence will be prepared for the mentor.</p>{bookingUrl ? <a href={bookingUrl} target="_blank" rel="noreferrer" className={buttonStyles({ className: "mt-5" })}>{booking.status === "scheduled" ? "Manage booking" : "Choose available time"}<ExternalLink className="h-4 w-4" /></a> : booking.status === "ready_to_schedule" ? <Alert tone="warning" className="mt-5">Payment is confirmed. Scheduling is being prepared; support can assign your slot from Admin.</Alert> : null}<Link href="/dashboard" className={buttonStyles({ variant: "ghost", className: "mt-3" })}>Back to dashboard</Link></Card>;
}

function ContextItem({ label, ready, value }: { label: string; ready: boolean; value: string | null }) {
  return <div className="rounded-lg border border-ui bg-surface-raised p-4"><FileCheck2 className={ready ? "h-4 w-4 text-success" : "h-4 w-4 text-subtle"} /><p className="mt-3 text-sm font-medium">{label}</p><p className="mt-1 text-xs text-muted">{value ?? (ready ? "Ready" : "Not available")}</p></div>;
}

function TrustItem({ icon: Icon, text }: { icon: typeof ShieldCheck; text: string }) {
  return <div className="flex items-center gap-2"><Icon className="h-4 w-4 text-brand-light" aria-hidden="true" />{text}</div>;
}
