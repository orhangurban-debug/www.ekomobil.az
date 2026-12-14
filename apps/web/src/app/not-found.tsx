import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Səhifə tapılmadı",
  description: "Axtardığınız səhifə mövcud deyil, silinib və ya ünvanı dəyişib.",
  robots: { index: false, follow: true }
};

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <div className="max-w-md">
        <p className="text-sm font-semibold uppercase tracking-widest text-[#0B5E87]">404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Səhifə tapılmadı</h1>
        <p className="mt-3 text-slate-500">
          Axtardığınız səhifə mövcud deyil, silinib və ya ünvanı dəyişib. Elan artıq aktiv olmaya bilər.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/listings" className="btn-primary">
            Elanlara bax
          </Link>
          <Link href="/" className="btn-secondary">
            Ana səhifə
          </Link>
        </div>
      </div>
    </div>
  );
}
