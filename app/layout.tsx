import type { Metadata } from "next";
import { Poppins, Righteous, Roboto } from "next/font/google";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import "./globals.css";

const roboto = Roboto({ variable: "--font-roboto", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const righteous = Righteous({ variable: "--font-righteous", subsets: ["latin"], weight: "400" });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  title: { default: "Paldo Developers Group", template: "%s · Paldo Devs" },
  description: "Tech events shared by the Paldo developer community in the Philippines.",
};

export default function RootLayout({ children, drawer }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${roboto.variable} ${righteous.variable} ${poppins.variable} h-full scroll-pt-24 antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:p-2">Skip to content</a>
        <SiteHeader />
        <div id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-16">{children}</div>
        <SiteFooter />
        {drawer}
      </body>
    </html>
  );
}
