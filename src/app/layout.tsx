import type { ReactNode } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { ThemeProvider } from "@/features/theme/ThemeProvider";
import { THEME_BOOT_SCRIPT, THEME_COOKIE, isThemeMode } from "@/features/theme/theme";
import { MENU_BOOT_SCRIPT } from "@/features/navigation/utils/menu-boot-script";
import { FormErrorFocus } from "@/components/shared/FormErrorFocus";
import { NumberInputWheelGuard } from "@/components/shared/NumberInputWheelGuard";
import { ServiceWorkerRegister } from "@/components/shared/ServiceWorkerRegister";
import { BrandLoaderHost } from "@/components/shared/BrandLoaderHost";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PrioSuite LTE",
  },
  icons: {
    icon: "/PrioSuite_Favicon_Pack/favicon-32x32.png",
    apple: "/PrioSuite_Favicon_Pack/apple-touch-icon.png",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover" as const,
  themeColor: "#0891b2",
};

type RootLayoutProps = {
  children: ReactNode;
};

/**
 * Next.js requires <html> and <body> in the root layout.
 * Locale is resolved via next-intl for the lang attribute.
 */
export default async function RootLayout({ children }: RootLayoutProps) {
  const [locale, cookieStore] = await Promise.all([getLocale(), cookies()]);
  const storedTheme = cookieStore.get(THEME_COOKIE)?.value;
  const theme = isThemeMode(storedTheme) ? storedTheme : "light";

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased${theme === "dark" ? " dark" : ""}`}
      style={{ colorScheme: theme }}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-background font-sans text-foreground">
        <FormErrorFocus />
        <NumberInputWheelGuard />
        <ServiceWorkerRegister />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <Script
          id="mfin-menu-boot-script"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: MENU_BOOT_SCRIPT }}
        />
        <ThemeProvider initialTheme={theme}>
          {children}
          <BrandLoaderHost />
        </ThemeProvider>
      </body>
    </html>
  );
}
