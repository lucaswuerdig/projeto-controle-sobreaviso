import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sobreaviso Appmax",
  description: "Escala de sobreaviso, substituições e relatório de horas",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
