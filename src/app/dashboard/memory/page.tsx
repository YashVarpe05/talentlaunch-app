import { redirect } from "next/navigation";

export const metadata = { title: "Career Intelligence" };

export default async function CareerMemoryPage() {
  redirect("/dashboard/career");
}
