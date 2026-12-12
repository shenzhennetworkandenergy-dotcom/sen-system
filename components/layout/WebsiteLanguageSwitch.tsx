import { changeWebsiteLanguage } from "@/lib/public-website/language-action";
import type { WebsiteLanguage } from "@/lib/public-website/presentation";

export function WebsiteLanguageSwitch({ language }: { language: WebsiteLanguage }) {
  return (
    <form action={changeWebsiteLanguage} aria-label="Website language" className="inline-flex shrink-0 overflow-hidden rounded-full border border-sky-800/25 bg-white/65 text-xs font-bold text-blue-950">
      <button type="submit" name="language" value="en" lang="en" aria-pressed={language === "en"}
        className="min-h-9 px-2.5 aria-pressed:bg-blue-800 aria-pressed:text-white">EN</button>
      <button type="submit" name="language" value="bn" lang="bn" aria-pressed={language === "bn"}
        className="min-h-9 px-2.5 aria-pressed:bg-blue-800 aria-pressed:text-white">বাংলা</button>
    </form>
  );
}
