import { BrandingProvider } from '@/components/BrandingProvider';
import { getBranding } from '@/lib/branding-server';
export const dynamic = 'force-dynamic';
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  metadataBase: new URL('https://podelam24.ru'),
  title: "ПО ДЕЛАМ - Агрегатор заказов",
  description: "Поиск работы и специалистов, подработки. Все для строительства и ремонта: мастер на час, грузчики и другие услуги.",
  icons: {
    icon: "/icon.png",
    apple: "/icon.png",
  },
  verification: {
    yandex: ["46cd23352c691aac", "b1d0ee1f0c0830e4"],
  },
  openGraph: {
    title: "ПО ДЕЛАМ - Свежие заказы и работа",
    description: "Агрегатор заказов по всем городам. Найди подработку, работу или крутых специалистов: мастер на час, грузчики, IT и многое другое.",
    url: "https://podelam24.ru",
    siteName: "ПО ДЕЛАМ",
    images: [
      {
        url: "/preview-banner.jpg", // Сюда нужно будет положить широкую картинку 1200x630 в папку public
        width: 1200,
        height: 630,
        alt: "Превью приложения ПО ДЕЛАМ",
      },
    ],
    locale: "ru_RU",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "ПО ДЕЛАМ - Свежие заказы и работа",
    description: "Агрегатор заказов по всем городам. Найди подработку, работу или крутых специалистов.",
    images: ["/preview-banner.jpg"],
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const brand = await getBranding();
  const rgb = [1, 3, 5].map(i => parseInt(brand.accent.slice(i, i + 2), 16)).join(' ');
  return (
    <html lang="ru" style={{ "--accent-rgb": rgb } as React.CSSProperties}>
      <head>
        <meta name="color-scheme" content="only light" />
        <meta name="theme-color" content="#ffffff" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
        <Script src="https://st.max.ru/js/max-web-app.js" strategy="beforeInteractive" />
      </head>
      <body className="bg-[#efefef] text-black antialiased"><BrandingProvider value={brand}>{children}</BrandingProvider></body>
    </html>
  );
}
