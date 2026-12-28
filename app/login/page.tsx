import { brandRequest, manager } from "@/lib/attara/access";
import { redirect } from "next/navigation";
import Link from "next/link";
import { SignInShell } from "./SignInShell";
import { customerPhoneAuthEnabled } from "@/lib/auth/customer-phone-access";
import { lastCustomerLoginMethod } from "@/lib/auth/customer-login-method";
import { customerPinEnabled } from "@/lib/auth/customer-pin";
import { redirectAuthenticatedUser } from "@/lib/auth/session";
import { safeEpsProductResume } from "@/lib/orders/eps-product-checkout";
import { accountDeletionPath } from "@/lib/auth/account-deletion";
import { LoginForm } from "./LoginForm";
import { orderCartPath } from "@/lib/whatsapp/cart-link";
import { CustomerEmailSignIn, OrderEmailSignIn } from "./CustomerEmailSignIn";
import { AttaraSignIn } from "./AttaraSignIn";
import { attaraCheckoutTarget, readAttaraIntent } from "@/lib/attara/order";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string; order?: string; method?: string; portal?: string }>;
}) {
  const params = await searchParams;
  const orderPath = orderCartPath(params.order);
  if (orderPath) {
    await redirectAuthenticatedUser(orderPath);
    return <OrderEmailSignIn key={orderPath} next={orderPath} />;
  }
  const accountDeletion = params.next === accountDeletionPath;
  const next = accountDeletion ? accountDeletionPath : params.next === "/cart" ? "/cart" : safeEpsProductResume(params.next);
  const requestedMethod = params.method === "email" || params.method === "phone" || params.method === "username" ? params.method : null;
  const powerSemiOrder = next?.startsWith("/checkout/powersemi?");
  const brand = await brandRequest();
  if (brand && !next && !params.method && await manager()) redirect("/manage");
  await redirectAuthenticatedUser(next);
  if (next?.startsWith("/checkout/al-attara?")) {
    const id = new URL(next, "https://sen.com.bd").searchParams.get("request");
    const intent = await readAttaraIntent(id ?? undefined);
    if (!intent) redirect(next);
    return <AttaraSignIn key={intent.id} id={intent.id} next={next}
      back={attaraCheckoutTarget()!.shop + "/products/" + intent.slug + "#purchase"} />;
  }
  if (!accountDeletion && !powerSemiOrder && (!requestedMethod || (brand && requestedMethod === "email"))) {
    const query = new URLSearchParams(next ? { next } : {});
    if (!brand && params.portal === "staff") query.set("portal", "staff");
    const loginHref = query.size ? `/login?${query}` : "/login";
    if (brand) {
      return (
        <main className="aa-sign">
          <h1>Welcome to Al Attara</h1>
          <section data-inline-sign-in>
            <CustomerEmailSignIn next={next} loginHref={loginHref}
              pinEnabled={customerPinEnabled()} startWithPin={params.method === "pin"} />
          </section>
          <div className="aa-links">
            <Link href="/register">Create account</Link>
            <Link href="/forgot-password">Forgot password?</Link>
          </div>
        </main>
      );
    }
    const employeeIdHref = params.portal === "staff" ? `/login?method=email&${query}` : undefined;
    return <SignInShell><CustomerEmailSignIn next={next} loginHref={loginHref} employeeIdHref={employeeIdHref}
      pinEnabled={customerPinEnabled()} startWithPin={params.method === "pin"} /></SignInShell>;
  }
  const phoneEnabled = customerPhoneAuthEnabled();
  const remembered = await lastCustomerLoginMethod();
  const method = requestedMethod ?? (params.portal === "staff" ? "email" : powerSemiOrder || accountDeletion ? "username" : remembered ?? (phoneEnabled ? "phone" : "email"));
  const useUsername = method === "username";
  const usePhone = phoneEnabled && method === "phone";
  const bangla = usePhone || useUsername;
  const pinEnabled = customerPinEnabled();
  const loginHref = (method: string) => `/login?${new URLSearchParams(next ? { method, next } : { method })}`;
  const registerQuery = new URLSearchParams(next ? { next } : {});
  if (useUsername) registerQuery.set("source", "powersemi");
  const registerHref = registerQuery.size ? `/register?${registerQuery}` : "/register";

  return (
    <main className="mx-auto max-w-md px-6 py-16">
      <h1 className="text-3xl font-bold">{bangla ? "লগইন" : "Login"}</h1>
      {next ? <p className="mt-2 text-sm text-[var(--muted-text)]">{accountDeletion
        ? (bangla ? "অ্যাকাউন্ট মুছে ফেলার অনুরোধ করতে লগইন করুন।" : "Sign in to request account deletion.")
        : "লগইন করলে বেছে রাখা পণ্য ও পরিমাণ দিয়ে অর্ডার এগোবে।"}</p> : null}
      {params.error ? (
        <div role="alert" className="mt-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900">
          {params.error}
        </div>
      ) : null}
      {params.message ? (
        <div role="status" className="mt-6 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          {params.message}
        </div>
      ) : null}
      <LoginForm key={method} next={next} useUsername={useUsername} usePhone={usePhone} pinEnabled={pinEnabled} />
      {useUsername ? (
        <div className="mt-4 grid gap-2 text-sm">
          <p>পাসওয়ার্ড ভুলে গেলে SEN-এর সাথে যোগাযোগ করুন।</p>
          <Link href={loginHref("email")}>বিদ্যমান SEN অ্যাকাউন্ট দিয়ে লগইন</Link>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {phoneEnabled ? <Link href={loginHref(usePhone ? "email" : "phone")}>{usePhone ? "ইমেইল দিয়ে লগইন" : "Sign in with phone"}</Link> : null}
          <Link href={loginHref("username")}>PowerSemi ইউজারনেম দিয়ে লগইন</Link>
          <Link href="/forgot-password">Forgot password?</Link>
        </div>
      )}
      {!accountDeletion ? <Link href={registerHref} className="mt-5 block rounded-lg border px-4 py-3 text-center font-semibold">
        {bangla ? "নতুন অ্যাকাউন্ট তৈরি করুন" : "Create account"}
      </Link> : null}
    </main>
  );
}
