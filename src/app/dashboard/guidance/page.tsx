import { redirect } from "next/navigation";

import { CareerGuidanceCheckout } from "@/components/guidance/career-guidance-checkout";
import { getCareerGuidancePricing } from "@/lib/admin-config";
import { getCareerGuidanceBookingUrl, getLatestCareerGuidanceBooking } from "@/lib/career-guidance";
import { getCareerLaunchState } from "@/lib/career-launch";
import { getAuthUserId } from "@/lib/server-auth";

export const metadata = {
  title: "Career Launch 1:1",
  description: "Book focused one-on-one career guidance grounded in your Talent Launch profile.",
};

export default async function CareerGuidancePage() {
  const userId = await getAuthUserId();
  if (!userId) redirect("/sign-in");
  const [pricing, booking, profile] = await Promise.all([
    getCareerGuidancePricing(),
    getLatestCareerGuidanceBooking(userId),
    getCareerLaunchState(userId),
  ]);
  const bookingUrl = booking && ["ready_to_schedule", "scheduled"].includes(booking.status)
    ? booking.providerBookingUrl ?? await getCareerGuidanceBookingUrl(booking.id)
    : null;

  return (
    <CareerGuidanceCheckout
      pricing={{ amount: pricing.amount, currency: pricing.currency, active: pricing.isActive }}
      booking={booking}
      bookingUrl={bookingUrl}
      profile={profile}
    />
  );
}
