import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Daxil ol",
  description: "EkoMobil hesabınıza daxil olun.",
  alternates: { canonical: "/login" },
  robots: { index: false, follow: true }
};

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
