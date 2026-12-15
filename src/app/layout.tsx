import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "멘토정산 · 로아이랩",
  description: "멘토 서류 수집과 정산 관리",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
