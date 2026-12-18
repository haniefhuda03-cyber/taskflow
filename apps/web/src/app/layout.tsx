import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import { MswProvider } from "@/components/msw-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "TaskFlow API Studio",
  description: "An interactive Agile board and REST API showcase.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark">
      <body>
        <MswProvider>
          <AppShell>{children}</AppShell>
        </MswProvider>
      </body>
    </html>
  );
}
