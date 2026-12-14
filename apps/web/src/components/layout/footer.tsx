import Link from "next/link";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ContactActionButton } from "@/components/support/contact-action-button";

export function Footer({ logoUrl }: { logoUrl: string }) {
  return (
    <footer className="mt-24 bg-[#0B0F14] text-[#B9C0CA]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
          <div className="col-span-2 md:col-span-1">
            <BrandLogo logoUrl={logoUrl} size="footer" tone="dark" />
            <p className="mt-4 max-w-[16rem] text-sm leading-relaxed text-[#9AA3AE]">Azərbaycanın şəffaf avtomobil bazarı: 360° baxış, bazar qiyməti və VIN tarixçəsi.</p>
          </div>

          <div>
            <h4 className="font-data text-xs font-semibold uppercase tracking-[0.12em] text-[#4DB8E8]">Platforma</h4>
            <ul className="mt-4 space-y-2.5">
              {[
                { href: "/listings", label: "Elanlar" },
                { href: "/parts", label: "Mağaza elanları" },
                { href: "/services", label: "Servislər və ustalar" },
                { href: "/publish", label: "Elan yerləşdir" },
                { href: "/pricing", label: "Elan qiymətləri" },
                { href: "/dealers", label: "Salonlar" },
                { href: "/advertise", label: "Reklam ver" }
              ].map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-[#D5DAE0] transition hover:text-[#4DB8E8]">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-data text-xs font-semibold uppercase tracking-[0.12em] text-[#4DB8E8]">Alıcı üçün</h4>
            <ul className="mt-4 space-y-2.5">
              {[
                { href: "/trust#vin-yoxlama", label: "VIN yoxlaması" },
                { href: "/trust#servis-tarixcesi", label: "Servis tarixçəsi" },
                { href: "/trust#yurus-tesdigi", label: "Yürüş təsdiqi" },
                { href: "/trust#qeza-arxivi", label: "Qəza arxivi" },
                { href: "/rules/auction", label: "Auksion qaydaları" }
              ].map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-sm text-[#D5DAE0] transition hover:text-[#4DB8E8]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-data text-xs font-semibold uppercase tracking-[0.12em] text-[#4DB8E8]">Hüquqi sənədlər</h4>
            <ul className="mt-4 space-y-2.5">
              {[
                { href: "/rules", label: "Qaydalar" },
                { href: "/terms", label: "İstifadə şərtləri" },
                { href: "/privacy", label: "Məxfilik siyasəti" },
                { href: "/legal", label: "Hüquqi məlumat" },
                { href: "/refund-policy", label: "Geri qaytarma siyasəti" }
              ].map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="text-sm text-[#D5DAE0] transition hover:text-[#4DB8E8]">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="font-data text-xs font-semibold uppercase tracking-[0.12em] text-[#4DB8E8]">Əlaqə</h4>
            <ul className="mt-4 space-y-2.5">
              <li>
                <ContactActionButton intent="support" className="text-sm text-[#D5DAE0] transition hover:text-[#4DB8E8] !bg-transparent !border-0 !p-0 !shadow-none font-normal" variant="link" />
              </li>
              <li className="text-sm text-[#9AA3AE]">Bakı, Azərbaycan</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-center gap-2 border-t border-[#1E242C] pt-8 sm:flex-row sm:justify-between">
          <p className="font-data text-xs text-[#9AA3AE]">
            © {new Date().getFullYear()} EkoMobil. Bütün hüquqlar qorunur.
          </p>
        </div>
      </div>
    </footer>
  );
}
