import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QLD Naturopath Finder",
  description: "Scrape and export Queensland naturopath contact details",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
