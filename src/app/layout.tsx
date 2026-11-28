import type { Metadata, Viewport } from "next";
import { DM_Mono, Instrument_Sans, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const schibstedGrotesk = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-next-display",
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-next-body",
  display: "swap",
});

const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-next-outlier",
  display: "swap",
});

export const metadata: Metadata = {
  title: "KaamKatha: Voice Work Passport and Payment Ledger",
  description:
    "Har Kaam Ka Hisaab, Ab Awaaz Ke Saath. Turn short Hindi and Hinglish voice notes into structured attendance, wage records, and itemised bills.",
  manifest: "/manifest.webmanifest",
  icons: [{ url: "/icon.svg", type: "image/svg+xml" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1b7a53",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${schibstedGrotesk.variable} ${instrumentSans.variable} ${dmMono.variable}`}
    >
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
