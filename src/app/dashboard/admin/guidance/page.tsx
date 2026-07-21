import { CalendarCheck2 } from "lucide-react";

import { getCurrentAdmin } from "@/lib/admin";
import { listAdminCareerGuidanceBookings } from "@/lib/career-guidance";
import { updateGuidanceBookingAction } from "./actions";

export default async function AdminGuidancePage({ searchParams }: { searchParams: Promise<{ updated?: string; error?: string }> }) {
  const admin = await getCurrentAdmin();
  if (!admin) return null;
  const [bookings, params] = await Promise.all([listAdminCareerGuidanceBookings(), searchParams]);
  return (
    <div className="space-y-6">
      <header><h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarCheck2 className="h-5 w-5 text-brand-light" />Career guidance</h2><p className="mt-1 text-sm text-muted">Paid mentor sessions, scheduling state, assignment, and delivery status.</p></header>
      {(params.updated || params.error) && <p className={`border px-4 py-3 text-sm ${params.error ? "border-danger/30 bg-danger/10 text-danger" : "border-success/30 bg-success/10 text-success"}`}>{params.error ?? params.updated}</p>}
      <div className="overflow-x-auto border border-ui">
        <table className="w-full min-w-[1080px] text-left text-xs">
          <thead className="bg-surface-raised text-subtle"><tr>{["User", "Goal", "Focus", "Status", "Scheduled", "Payment", "Manage"].map((label) => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead>
          <tbody>{bookings.map((booking) => (
            <tr key={booking.id} className="border-t border-ui align-top">
              <td className="px-4 py-3"><p className="font-medium text-foreground">{booking.userName ?? "Unnamed user"}</p><p className="mt-1 text-subtle">{booking.userEmail ?? booking.userId}</p></td>
              <td className="max-w-64 px-4 py-3"><p className="font-medium text-foreground">{booking.intake.targetRole}</p><p className="mt-1 line-clamp-2 text-subtle">{booking.intake.currentChallenge}</p></td>
              <td className="px-4 py-3 text-subtle">{booking.intake.focusAreas.map((area) => area.replaceAll("_", " ")).join(", ")}</td>
              <td className="px-4 py-3 capitalize text-foreground">{booking.status.replaceAll("_", " ")}</td>
              <td className="px-4 py-3 text-subtle">{formatDate(booking.scheduledAt)}</td>
              <td className="px-4 py-3 font-mono text-[11px] text-subtle">{booking.paymentId ?? "Pending"}</td>
              <td className="px-4 py-3"><form action={updateGuidanceBookingAction} className="grid w-72 gap-2"><input type="hidden" name="bookingId" value={booking.id} /><select name="status" defaultValue={booking.status} className="field"><option value="ready_to_schedule">Ready to schedule</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><input name="scheduledAt" type="datetime-local" defaultValue={localDateInput(booking.scheduledAt)} className="field" /><input name="mentorUserId" defaultValue={booking.mentorUserId ?? ""} placeholder="Admin user ID assigned as mentor" className="field" /><button className="bg-brand px-3 py-2 font-medium text-white">Save</button></form></td>
            </tr>
          ))}{bookings.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted">No career guidance bookings yet.</td></tr>}</tbody>
        </table>
      </div>
    </div>
  );
}

function formatDate(value: string | null): string {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function localDateInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}
