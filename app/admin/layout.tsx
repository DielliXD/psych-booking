import type { Metadata, Viewport } from "next";
import { bricolage, figtree } from "@/app/fonts";
import { AdminShell } from "@/components/admin/AdminShell";
import sq from "@/messages/sq.json";
import "../globals.css";

// A separate root layout: /admin isn't under /sq or /en. The panel is Albanian only.
export const metadata: Metadata = {
  title: "Paneli · Shprehu",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F6F5" },
    { media: "(prefers-color-scheme: dark)", color: "#0E2629" },
  ],
};

const messages = { admin: sq.admin, theme: sq.theme };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sq" className={`${figtree.variable} ${bricolage.variable}`} suppressHydrationWarning>
      <body>
        <AdminShell messages={messages}>{children}</AdminShell>
      </body>
    </html>
  );
}
