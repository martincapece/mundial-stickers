import type { Metadata, Viewport } from "next";
import { Onest, Unbounded } from "next/font/google";
import "./globals.css";

const body = Onest({ variable: "--font-body", subsets: ["latin"] });
const display = Unbounded({ variable: "--font-unbounded", subsets: ["latin"], weight: ["500", "700", "800"] });

export const metadata: Metadata = {
  title: { default: "Mundial de Stickers PDM", template: "%s · Mundial PDM" },
  description: "El torneo anual de stickers del grupo PDM.",
  appleWebApp: { capable: true, title: "Mundial PDM", statusBarStyle: "black-translucent" },
  // Es público pero para el grupo: que no aparezca en buscadores.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1630" },
  ],
  width: "device-width",
  initialScale: 1,
};

/** Aplica el tema elegido (claro/oscuro) antes de dibujar la página, para que no parpadee. */
const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${body.variable} ${display.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
