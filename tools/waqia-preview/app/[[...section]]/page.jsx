import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/session";
import { dashboardPathForRole } from "@/lib/constants/routes";
import Store from "../Store";
import Login from "../Login";
import { initial } from "@/lib/waqia/content.mjs";

export default async function Page({ params, searchParams }) {
  const path = "/" + ((await params).section ?? []).join("/");
  const lang = (await headers()).get("x-waqia-lang") === "en" ? "en" : "zh";
  const query = Object.fromEntries(Object.entries(await searchParams).filter(([, value]) => typeof value === "string"));
  const { profile } = await getCurrentProfile();
  if (profile && (profile.status !== "active" || profile.archived_at)) redirect("/logout");
  if (path === "/login") {
    if (profile) redirect(dashboardPathForRole(profile.role));
    return <Login language={lang} names={{ en: initial.identity.name.en, zh: initial.identity.name.zh }}
      logo={initial.identity.logo} startWithPin={query.method === "pin"} next={query.next === "/cart" ? "/cart" : null} />;
  }
  return <Store path={path} lang={lang} query={query} profile={profile} />;
}
