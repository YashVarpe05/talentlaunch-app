import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Poppins } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { SmoothScroll } from "@/components/smooth-scroll";
import { ProductAnalytics } from "@/components/telemetry/product-analytics";
import { getAppOrigin } from "@/lib/app-url";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jetBrainsMono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["500", "600", "700"] });

export const viewport: Viewport = {
  themeColor: "#080a12",
};

export const metadata: Metadata = {
  metadataBase: new URL(getAppOrigin()),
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
        className={`${inter.variable} ${jetBrainsMono.variable} ${poppins.variable} h-full antialiased`}
      >
        <body className="min-h-full" suppressHydrationWarning>
          <SmoothScroll />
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
