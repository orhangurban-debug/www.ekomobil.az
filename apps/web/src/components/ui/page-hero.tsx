import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface PageHeroProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  badge?: string;
  actions?: ReactNode;
  variant?: "light" | "dark";
}

export function PageHero({ title, subtitle, icon: Icon, badge, actions, variant = "dark" }: PageHeroProps) {
  const isDark = variant === "dark";

  return (
    <div className={isDark ? "page-hero page-hero-dark" : "page-hero"}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-4">
            {Icon && (
              <div className={`icon-tile shrink-0 ${isDark ? "bg-[#161B22] text-[#4DB8E8]" : "icon-tile-teal"}`}>
                <Icon className="h-6 w-6" strokeWidth={2.25} aria-hidden="true" />
              </div>
            )}
            <div>
              {badge && (
                <span className={`mb-2 inline-flex font-data text-[12px] font-bold uppercase tracking-[0.12em] ${isDark ? "text-[#4DB8E8]" : "text-[#0B5E87]"}`}>
                  {badge}
                </span>
              )}
              <h1 className={`font-display text-2xl font-bold sm:text-4xl ${isDark ? "text-[#F4F2EE]" : "text-[#0B0F14]"}`}>
                {title}
              </h1>
              {subtitle && (
                <p className={`mt-1.5 text-sm sm:text-base ${isDark ? "text-[#B9C0CA]" : "text-[#4A525E]"}`}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
        </div>
      </div>
    </div>
  );
}
