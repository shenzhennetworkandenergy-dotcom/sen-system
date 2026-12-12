"use server";

import { cookies } from "next/headers";

export async function changeWebsiteLanguage(form: FormData) {
  const language = form.get("language");
  if (language !== "en" && language !== "bn") return;
  (await cookies()).set("sen-website-language", language, {
    sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365, path: "/",
  });
}
