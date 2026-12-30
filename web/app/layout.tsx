import "./globals.css";
import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import { Footer, Header } from "@/components/site/shell";
import { CURRENT } from "@/lib/site";

// Variable in weight and width: headings use the wide end, and the
// variable-proximity demo needs a real weight axis.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-sans", display: "swap" });

const description = `${CURRENT.length} React components you copy into your project and own: controls, feedback, data, type, objects and WebGL materials. A person or an AI agent can install one.`;

export const metadata: Metadata = {
  metadataBase: new URL("https://edwson.github.io/ReactOmega/"),
  title: { default: "ReactOmega: React components you keep", template: "%s in ReactOmega" },
  description,
  openGraph: { title: "ReactOmega: React components you keep", description, type: "website", images: ["og.png"] },
  twitter: { card: "summary_large_image" },
};

const theme = `try{var t=localStorage.getItem("ro-theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.dataset.theme="dark"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body className="min-h-screen font-sans antialiased">
        <Header />
        {children}
        <Footer />
      </body>
    </html>
  );
}
