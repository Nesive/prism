// The sign-in pages' frame (login, register, init, OAuth consent, step-up
// 2FA): the library's AuthShell with the site's name and icon, the public
// notices above the form, and the legal links at the foot.
// The /login route gets the prism-refraction scene:
// one beam in, five spectrum rays out to the five services.

import { AuthShell as UiAuthShell } from "@siiway/ui-react";
import type { ReactNode } from "react";
import { useRef } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useApi } from "../lib/api-context";
import { NoticeBoard } from "./NoticeBoard";
import { LegalFooter } from "./LegalFooter";

interface AuthShellProps {
  children: ReactNode;
  /** Column max width in px. Defaults to 400 (forms); consent screens use 440. */
  maxWidth?: number;
  /** Vertical gap between column children in px. Defaults to 20. */
  gap?: number;
  /** Hide the brand header (e.g. while branding is unknown). */
  hideBrand?: boolean;
}

const RAYS: Array<[string, number, number, number, number]> = [
  ["prism-r1", 352, 252, 620, 96],
  ["prism-r2", 358, 268, 620, 178],
  ["prism-r3", 362, 284, 620, 262],
  ["prism-r4", 360, 300, 620, 348],
  ["prism-r5", 354, 316, 620, 436],
];

function PrismScene({ siteName }: { siteName?: string }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const services = t("auth.prismServices", { returnObjects: true }) as string[];
  const onMove = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--beam-rot", `${(y * -7).toFixed(2)}deg`);
    el.style.setProperty("--fan-rot", `${(x * 2.4 + y * 1.6).toFixed(2)}deg`);
  };
  return (
    <div className="prism-scene" ref={ref} onMouseMove={onMove}>
      <div className="prism-brand">
        <span className="prism-mark" />
        {(siteName || "Prism").toUpperCase()}
        {siteName && siteName.toLowerCase() !== "prism" && (
          <span className="prism-brandsub">PRISM</span>
        )}
      </div>
      <svg className="prism-optics" viewBox="0 0 640 560" aria-hidden="true">
        <defs>
          <linearGradient id="prism-beam" x1="0" x2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset="1" stopColor="currentColor" />
          </linearGradient>
        </defs>
        <g className="prism-beamg">
          <line className="prism-beam" x1="-20" y1="330" x2="252" y2="262" />
        </g>
        {RAYS.map(([cls, x1, y1, x2, y2]) => (
          <line
            key={cls}
            className={`prism-ray ${cls}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
          />
        ))}
        <polygon className="prism-glass" points="300,120 196,420 404,420" />
        <polygon className="prism-glassedge" points="300,120 196,420 404,420" />
        <line className="prism-base" x1="120" y1="420" x2="560" y2="420" />
      </svg>
      <ul className="prism-svc">
        {services.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      <div className="prism-headline">
        <h2>
          {t("auth.prismHeadline1")}
          <br />
          {t("auth.prismHeadline2")}
        </h2>
        <p>{t("auth.prismSub")}</p>
      </div>
    </div>
  );
}

export function AuthShell({
  children,
  maxWidth,
  gap,
  hideBrand,
}: AuthShellProps) {
  const api = useApi();
  const location = useLocation();
  const { t } = useTranslation();
  const { data: site } = useQuery({
    queryKey: ["site"],
    queryFn: api.site,
    staleTime: 60_000,
  });

  const hasFooter = !!(
    site?.has_privacy_policy ||
    site?.has_terms_of_service ||
    site?.show_powered_by
  );
  const footer = hasFooter ? (
    <div data-nosnippet="">
      <LegalFooter as="div" />
    </div>
  ) : undefined;

  if (location.pathname === "/login") {
    return (
      <main className="prism-stage">
        <PrismScene siteName={site?.site_name} />
        <section className="prism-panel" aria-label={t("auth.signIn")}>
          <div className="prism-panel-inner">
            <NoticeBoard />
            {children}
            {footer}
          </div>
        </section>
      </main>
    );
  }

  return (
    <UiAuthShell
      brand={
        !hideBrand && site
          ? { name: site.site_name, iconUrl: site.site_icon_url ?? undefined }
          : undefined
      }
      above={<NoticeBoard />}
      footer={footer}
      maxWidth={maxWidth}
      gap={gap}
    >
      {children}
    </UiAuthShell>
  );
}
