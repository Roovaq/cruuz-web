import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

import "./globals.css";

import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";

export const metadata: Metadata = {
  title: "CRUUZ | Smart. Secure. Rewarding.",
  description:
    "CRUUZ is a technology-powered mobility platform connecting riders, drivers, and businesses through safe, reliable, and intelligent transportation services.",
  keywords: [
    "CRUUZ",
    "Roovaq",
    "ride hailing",
    "mobility platform",
    "transportation",
    "Ghana transport",
    "driver app",
    "rider app",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
    >
      <body className="bg-[#101936] text-white antialiased">
        <Navbar />

        {children}

        <Footer />
      </body>
    </html>
  );
}