import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Secret Santa｜交換禮物",
  description: "六人限定的秘密交換禮物派對"
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-Hant"><body>{children}</body></html>;
}