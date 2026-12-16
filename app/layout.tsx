import type { Metadata } from "next";
import { PasswordGate } from "./components/PasswordGate";
import "./globals.css";
import "./matches-custom.css";

export const metadata: Metadata = {
  title: "Maç Tahminleri",
  description: "Yaklaşan futbol maçları ve istatistiksel sonuç olasılıkları.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>
        <PasswordGate>{children}</PasswordGate>
      </body>
    </html>
  );
}
