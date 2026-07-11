import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { ProductAnalytics } from "@/components/telemetry/product-analytics";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const viewport: Viewport = {
  themeColor: "#0a0c12",
};

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.APP_URL ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "http://localhost:3000"),
  ),
  title: {
    default: "Talent Launch — Get Recruiter-Ready",
    template: "%s | Talent Launch",
  },
  description:
    "Optimize your resume, LinkedIn and GitHub against any job description — ATS matching, AI rewrites, and one-click portfolio projects.",
  openGraph: {
    title: "Talent Launch — Get Recruiter-Ready",
    description:
      "Optimize your resume, LinkedIn and GitHub against any job description — ATS matching, AI rewrites, and one-click portfolio projects.",
    siteName: "Talent Launch",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Talent Launch — Get Recruiter-Ready",
    description:
      "Resume ATS matching, LinkedIn optimization, and GitHub portfolio builder — all in one place.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <ClerkProvider dynamic>
      <html
        lang="en"
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      >
        <body className="min-h-full" suppressHydrationWarning>
          {/* Skip to content — accessibility */}
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
          >
            Skip to content
          </a>
          <Suspense fallback={null}>
            <ProductAnalytics />
          </Suspense>
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
