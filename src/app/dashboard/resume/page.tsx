import { redirect } from "next/navigation";

export const metadata = {
  title: "Job Tailoring",
  description: "Understand a job, compare it with the Base Resume, and create a reviewable variant.",
};

export default function ResumePage() {
  redirect("/dashboard/applications?start=job");
}
