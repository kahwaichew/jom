import type { Metadata, Viewport } from "next";
import { Noto_Sans_SC, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// next/font downloads these at build time and serves them from Jom's own domain,
// so no request goes to Google Fonts at runtime (which is blocked in mainland China).
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-jakarta", display: "swap" });
const notoSC = Noto_Sans_SC({ subsets: ["latin"], variable: "--font-noto-sc", display: "swap", preload: false });

export const metadata: Metadata = {
  title: { default: "Jom", template: "%s · Jom" },
  description: "Plan to go, go as planned. Turn saved posts and a few preferences into a day-by-day trip.",
  applicationName: "Jom",
  appleWebApp: { capable: true, title: "Jom", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#C6F432",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${notoSC.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
