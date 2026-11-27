import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Capri — Trading & Stock Management",
  description: "Simple trading and stock management software",
  icons: {
    icon: "/favicon.ico",
    apple: "/logo.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
