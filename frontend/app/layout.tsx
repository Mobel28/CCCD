import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TextileFlow",
  description: "Textile design request and approval workflow",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
