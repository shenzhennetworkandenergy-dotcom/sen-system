"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { routes } from "@/lib/constants/routes";

export function WebsiteMobileNavigation({
  isAuthenticated = false,
  dashboardHref,
  dashboardLabel = "My Account",
  profileHref = routes.profile,
  cartCount = 0,
  createQuotation = false,
  links,
  downloadLabel = "Download SEN App",
  bengali = false,
}: {
  isAuthenticated?: boolean;
  dashboardHref?: string;
  dashboardLabel?: string;
  profileHref?: string;
  cartCount?: number;
  createQuotation?: boolean;
  links?: { label: string; href: string }[];
  downloadLabel?: string;
  bengali?: boolean;
}) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) {
        menu.current?.removeAttribute("open");
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.removeAttribute("open");
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <details ref={menu} className="sen-mobile-nav relative z-[120] lg:hidden">
      <summary className="sen-mobile-menu-trigger">
        <span className="sen-mobile-menu-icon" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span>{bengali ? "মেনু" : "Menu"}</span>
      </summary>
      <div className="sen-mobile-menu-panel">
        <nav className="grid gap-2" aria-label="Mobile navigation" onClick={(event) => {
          if ((event.target as Element).closest("a[href]")) menu.current?.removeAttribute("open");
        }}>
          {(links ?? [
            { href: routes.home, label: "Home" }, { href: routes.products, label: "Products" },
            { href: routes.about, label: "About" }, { href: routes.contact, label: "Contact" },
          ]).map((link, index) => <Link key={index} href={link.href} className="sen-mobile-menu-link">{link.label}</Link>)}
          <Link href="/app" className="sen-mobile-menu-link is-primary">{downloadLabel}</Link>
        {isAuthenticated ? (
          <>
            <Link
              href={routes.cart}
              className={`sen-mobile-menu-link ${cartCount > 0 ? "has-items" : ""}`}
            >
              {bengali ? "কার্ট" : "Cart"} {cartCount > 0 ? `(${cartCount})` : ""}
            </Link>
            <Link
              href={dashboardHref ?? routes.account}
              className="sen-mobile-menu-link"
            >
              {dashboardLabel}
            </Link>
            {createQuotation ? <Link href="/account/quotations/new" className="sen-mobile-menu-link">{bengali ? "কোটেশন তৈরি করুন" : "Create Quotation"}</Link> : null}
            <Link href={profileHref} className="sen-mobile-menu-link">
              {bengali ? "আমার প্রোফাইল" : "My Profile"}
            </Link>
            <a href={routes.logout} className="sen-mobile-menu-link">
              {bengali ? "লগআউট" : "Logout"}
            </a>
          </>
        ) : (
          <>
            <Link href={routes.login} className="sen-mobile-menu-link">
              {bengali ? "লগইন" : "Login"}
            </Link>
            <Link href={routes.requestQuote} className="sen-mobile-menu-link is-primary">
              {bengali ? "কোটেশন চেয়ে পাঠান" : "Request a Quote"}
            </Link>
          </>
        )}
        </nav>
      </div>
    </details>
  );
}
