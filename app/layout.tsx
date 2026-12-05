import type { Metadata, Viewport } from "next";
import "../src/style.css";

export const metadata: Metadata = {
  title: "Snote | Employee Attendance System",
  description: "Snote Employee Attendance System",
  icons: { icon: "/snote-favicon.svg", apple: "/snote-favicon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b2b63",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
