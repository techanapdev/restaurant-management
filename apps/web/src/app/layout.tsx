import type { Metadata } from "next";
import { Anuphan } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const thai = Anuphan({ variable: "--font-thai", subsets: ["thai", "latin"] });

export const metadata: Metadata = {
  title: "Restaurant Management",
  description: "ระบบจัดการร้านอาหาร",
  // On an iPad's home screen: opens without Safari's bars.
  appleWebApp: { capable: true, title: "ร้านอาหาร", statusBarStyle: "default" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${thai.variable} h-full antialiased`}>
      <body className="min-h-full text-stone-900">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
