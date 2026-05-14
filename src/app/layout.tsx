import type { Metadata, Viewport } from "next";
import { Toaster } from "react-hot-toast";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "AsoLink – Aso-Ebi Made Simple",
    template: "%s | AsoLink",
  },
  description:
    "Stop chasing people for Aso-Ebi money. Collect fabric payments, manage orders, and pay out hosts – all in one place.",
  keywords: ["aso-ebi", "aso ebi", "fabric", "wedding", "nigeria", "payments"],
  manifest: "/manifest.json",
  icons: { icon: "/icons/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#0D6E4B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            duration: 4000,
            style: {
              background: "#1a1a1a",
              color: "#fff",
              borderRadius: "12px",
            },
            success: { iconTheme: { primary: "#0D6E4B", secondary: "#fff" } },
            error: { iconTheme: { primary: "#dc2626", secondary: "#fff" } },
          }}
        />
      </body>
    </html>
  );
}
