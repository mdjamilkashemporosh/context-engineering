import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Support Studio",
  description: "Test support conversations and inspect the context behind each reply.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="antialiased">
      <body>{children}</body>
    </html>
  );
}
