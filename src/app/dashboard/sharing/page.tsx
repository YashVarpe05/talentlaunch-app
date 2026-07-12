import { redirect } from "next/navigation";

export const metadata = { title: "Talent Launch" };

export default async function SharingPage() {
  redirect("/dashboard");
}
