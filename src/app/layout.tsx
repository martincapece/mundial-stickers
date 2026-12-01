import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import "./globals.css";

const body = Onest({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Mundial de Stickers PDM", template: "%s · Mundial PDM" },
  description: "El torneo anual de stickers del grupo PDM.",
  appleWebApp: { capable: true, title: "Mundial PDM", statusBarStyle: "black-translucent" },
  // Es público pero para el grupo: que no aparezca en buscadores.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1e25" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${body.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
