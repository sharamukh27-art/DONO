import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.URL ?? "https://sharknocks.netlify.app"),
  twitter: { card: "summary_large_image" },
  title: "DONO, a door that only opens for two",
  description: "Two people, two phones, five doors. Send someone a private link and open them together.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#57504a" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
