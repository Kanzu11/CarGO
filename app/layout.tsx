import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Ethiopic } from "next/font/google";
import { FleetProvider } from "@/components/system/FleetProvider";
import { NetworkBanner } from "@/components/system/NetworkBanner";
import { Toaster } from "@/components/ui/Toast";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoEthiopic = Noto_Sans_Ethiopic({
  subsets: ["ethiopic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ethiopic",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#09090B",
  colorScheme: "light",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "CarGo — Fleet & Landmark Dispatch",
    template: "%s · CarGo",
  },
  description:
    "Landmark-first ride-hailing, Bajaj and local fleet dispatch for Ethiopia. Upfront locked ETB fares, live 3D fleet tracking and an ops command center.",
  applicationName: "CarGo",
  keywords: ["Ethiopia", "ride-hailing", "Bajaj", "dispatch", "fleet", "Adama", "Addis Ababa", "PWA"],
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CarGo",
  },
  formatDetection: { telephone: false },
  openGraph: {
    title: "CarGo — Fleet & Landmark Dispatch",
    description: "Ride-hailing, Bajaj and fleet dispatch engineered for Ethiopia.",
    type: "website",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${notoEthiopic.variable}`}>
      <head>
        <link rel="preconnect" href="https://services.arcgisonline.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://tiles.openfreemap.org" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://basemaps.cartocdn.com" crossOrigin="anonymous" />
      </head>
      <body>
        <FleetProvider>
          <NetworkBanner />
          {children}
          <Toaster />
        </FleetProvider>
      </body>
    </html>
  );
}
