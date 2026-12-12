import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";

import { WebsiteMobileNavigation } from "@/components/layout/WebsiteMobileNavigation";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { ProductSearch } from "@/components/catalog/ProductSearch";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { siteConfig } from "@/config/site";
import { getCurrentProfile } from "@/lib/auth/session";
import { dashboardPathForRole, routes } from "@/lib/constants/routes";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPublishedWebsiteContent, getWebsiteLanguage, websiteImagePath } from "@/lib/public-website/server";
import type { WebsiteContent } from "@/lib/public-website/content";
import { localizeWebsiteContent } from "@/lib/public-website/presentation";
import { WebsiteLanguageSwitch } from "./WebsiteLanguageSwitch";
import "@/components/home/public-home.css";
import {
  FloatingChat,
  type FloatingConversation,
} from "@/components/support/FloatingChat";

export async function WebsiteHeader({ draft, preview = false }: { draft?: WebsiteContent<"header">; preview?: boolean }) {
  await connection();
  const [{ user, profile }, language, saved] = await Promise.all([
    getCurrentProfile(), getWebsiteLanguage(), draft ?? getPublishedWebsiteContent("header"),
  ]);
  const bengali = language === "bn";
  const content = localizeWebsiteContent(saved, language);
  const links = (content.menu ?? []).filter((item) => !item.hidden && item.href !== routes.products && item.href !== "/app")
    .map((item) => ({ href: item.href, label: bengali ? item.bn || item.en : item.en }));
  links.splice(links[0]?.href === "/" ? 1 : 0, 0, { href: routes.products, label: content.products });
  const dash = user ? dashboardPathForRole(profile?.role) : null;
  const label =
    profile?.role === "admin"
      ? bengali ? "অ্যাডমিন ড্যাশবোর্ড" : "Admin Dashboard"
      : profile?.role === "employee"
        ? bengali ? "কর্মী ড্যাশবোর্ড" : "Employee Dashboard"
        : bengali ? "গ্রাহক ড্যাশবোর্ড" : "Customer Dashboard";
  let cartCount = 0;
  let avatarUrl: string | null = null;
  let floatingConversation: FloatingConversation = null;
  if (profile) {
    const db = createSupabaseAdminClient();
    if (profile.avatar_path) {
      const signedAvatar = await db.storage
        .from("profile-avatars")
        .createSignedUrl(profile.avatar_path, 3600);
      avatarUrl = signedAvatar.data?.signedUrl ?? null;
    }
    const [{ data: cart }, { data: conversation }] = await Promise.all([
      db
        .from("shopping_carts")
        .select("id")
        .eq("profile_id", profile.id)
        .eq("status", "active")
        .maybeSingle(),
      db
        .from("support_conversations")
        .select("id,subject,status")
        .eq("profile_id", profile.id)
        .order("last_message_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (cart) {
      const { data: items } = await db
        .from("shopping_cart_items")
        .select("quantity")
        .eq("cart_id", cart.id);
      cartCount = (items ?? []).reduce(
        (total, item) => total + Number(item.quantity),
        0,
      );
    }
    if (conversation) {
      const { data: messages } = await db
        .from("support_messages")
        .select("id,body,created_at,sender_profile_id,support_attachments(id,original_file_name,mime_type)")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: false })
        .limit(20);
      floatingConversation = {
        ...conversation,
        messages: (messages ?? []).reverse().map((message) => ({
          id: message.id,
          body: message.body,
          created_at: message.created_at,
          is_customer: message.sender_profile_id === profile.id,
          attachments: message.support_attachments ?? [],
        })),
      };
    }
  }

  return (
    <>
      <header className="sen-header website-header sticky top-0 z-[80]" lang={language}>
        <div className="sen-header-shell website-header-shell">
          <Container className="sen-header-main website-header-main flex min-h-20 items-center justify-between gap-2 py-2">
        <Link
          href={routes.home}
          className="sen-brand-link shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          aria-label={`${siteConfig.company.fullName} home`}
        >
          <span className="sen-brand-mark">
            <Image
              src={content.logo ? websiteImagePath(content.logo, preview) : siteConfig.brandAsset.logo}
              alt={content.logoAlt}
              width={224}
              height={112}
              className="h-full w-full object-contain"
              unoptimized
              loading="eager"
            />
          </span>
          <span className="website-tagline">{content.tagline}</span>
        </Link>
        <nav className="website-desktop-nav hidden lg:block" aria-label="Public navigation">
          <ul className="sen-header-nav flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
            {links.map((item, index) => (
              <li key={index}>
                <Link href={item.href} className="sen-menu-box">
                  {item.label}
                </Link>
              </li>
            ))}
            <li><Link href="/app" className="sen-menu-box website-download">{content.download} <span aria-hidden="true">↓</span></Link></li>
          </ul>
        </nav>
        <div className="sen-header-actions hidden items-center gap-2 lg:flex">
          {dash ? (
            <>
              {profile?.role === "customer" ? (
                <span className="hidden 2xl:block"><Link href="/request-quote/general" className="sen-menu-box">{bengali ? "কোটেশন চেয়ে পাঠান" : "Request a Quote"}</Link></span>
              ) : null}
              <Link href={routes.cart} className={`sen-menu-box sen-cart-link ${cartCount > 0 ? "has-items" : ""}`}>
                {bengali ? "কার্ট" : "Cart"} {cartCount > 0 ? <span>{cartCount}</span> : null}
              </Link>
              <Link href={dash} className="sen-menu-box">
                {label}
              </Link>
              {profile?.role === "customer" ? <Link href="/account/quotations/new" className="sen-menu-box">{bengali ? "কোটেশন তৈরি করুন" : "Create Quotation"}</Link> : null}
              <Link href={routes.profile} className="sen-menu-box sen-profile-box">
                <ProfileAvatar
                  imageUrl={avatarUrl}
                  emoji={profile?.avatar_emoji}
                  name={profile?.full_name}
                  size={28}
                  className="ring-1 ring-white/30"
                />
                <span>{bengali ? "আমার প্রোফাইল" : "My Profile"}</span>
              </Link>
              <a href={routes.logout} className="sen-menu-box">
                {bengali ? "লগআউট" : "Logout"}
              </a>
            </>
          ) : (
            <>
              <Link href={routes.login} className="sen-menu-box">
                {bengali ? "লগইন" : "Login"}
              </Link>
              <Button
                href={siteConfig.publicCtas.requestQuote.href}
                size="sm"
                className="sen-menu-box sen-button-glow"
              >
                {bengali ? "কোটেশন চেয়ে পাঠান" : "Request a Quote"}
              </Button>
            </>
          )}
        </div>
        <div className="website-header-tools flex shrink-0 items-center gap-2">
          <WebsiteLanguageSwitch language={language} />
          <WebsiteMobileNavigation
          isAuthenticated={Boolean(user)}
          dashboardHref={dash ?? undefined}
          dashboardLabel={label}
          cartCount={cartCount}
          createQuotation={profile?.role === "customer"}
          links={links}
          bengali={bengali}
          downloadLabel={content.download}
          />
        </div>
          </Container>
          <Container className="pb-2">
            <ProductSearch compact bengali={bengali} className="sen-header-search mx-auto w-full max-w-xl" />
          </Container>
        </div>
      </header>
      <FloatingChat
        authenticated={Boolean(user)}
        conversation={floatingConversation}
      />
    </>
  );
}
