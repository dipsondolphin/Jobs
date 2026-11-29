import { cookies } from "next/headers";
import type { Metadata, Viewport } from "next";
import { CookieConsent } from "@/components/marketing/CookieConsent";
import { Inter } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { ServiceWorkerRegistration } from "@/components/pwa/ServiceWorkerRegistration";
import { PwaUi } from "@/components/pwa/InstallPrompt";
import { Footer } from "@/components/layout/Footer";
import { getSession } from "@/lib/auth";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://jobs.dexxabyte.com"),
  title: { default: "Dexxa Jobs OS — Find Your Next Job", template: "%s · Dexxa Jobs OS" },
  description: "Discover verified employers, graduate programmes, remote roles and career development tools across 200+ countries.",
  openGraph: { type: "website", siteName: "Dexxa Jobs OS", title: "Dexxa Jobs OS", description: "Global employment, recruitment and career development platform." },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: "#6d28d9", width: "device-width", initialScale: 1 };

const themeScript = `(function(){try{var t=localStorage.getItem('dexxa-theme')||'system';var d=t==='dark'||t==='contrast'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light');document.documentElement.classList.toggle('dark',d);try{var den=localStorage.getItem('dexxa-density')||'standard';document.documentElement.setAttribute('data-density',den);}catch(e){}}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const requested = cookieStore.get("dexxa_locale")?.value;
  const locale = requested === "fr" || requested === "ar" ? requested : "en";
  const direction = locale === "ar" ? "rtl" : "ltr";
  const session = await getSession();
  return (
    <html lang={locale} dir={direction} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://jobs.dexxabyte.com" />
        <meta name="color-scheme" content="light dark" />
      </head>
      <body className={inter.variable} style={{ fontFamily: "var(--font-primary)" }}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm">Skip to content</a>
        <ServiceWorkerRegistration />
        <PwaUi />
        <Header signedIn={Boolean(session)} kind={session?.user.kind} locale={locale} />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
