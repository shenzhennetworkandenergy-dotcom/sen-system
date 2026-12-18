import Image from "next/image";

export function EnglishDownload() {
  return (
    <section id="sen-english" aria-labelledby="english-title" className="flex flex-col items-start gap-5 rounded-3xl border border-teal-200 bg-gradient-to-br from-teal-50 to-white p-5 sm:flex-row sm:items-center sm:p-7">
      <Image unoptimized src="/english/piku.webp" width={112} height={112} alt="" className="w-24 shrink-0 sm:w-28" />
      <div className="min-w-0 flex-1">
        <span className="text-xs font-bold uppercase tracking-wider text-teal-700">Free · Offline · Android 8.0+</span>
        <h2 id="english-title" className="mt-1 text-2xl font-bold text-slate-900">SEN English</h2>
        <p lang="bn" className="mt-1 text-base leading-7 text-slate-700">পিকু বাংলায় বুঝিয়ে দেবে। ইংরেজি প্রশ্ন শুনে নিজে উত্তর দিন, ভুল হলে বাংলায় পরামর্শ শুনে আবার বলুন। ১২টি পাঠেও শুনুন বাংলা অর্থ আর ইংরেজি উচ্চারণ।</p>
        <p className="mt-2 text-sm text-slate-600">Version 1.2.0 · Offline voice practice · Microphone only for spoken answers.</p>
      </div>
      <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto">
        <a href="/downloads/sen-english-1.2.0.apk" download="sen-english-1.2.0.apk"
          className="rounded-xl bg-teal-700 px-5 py-3 text-center text-sm font-bold !text-white hover:bg-teal-800">
          Download English APK ↓
        </a>
        <a href="/english/index.html" lang="bn" className="rounded-xl border border-teal-200 bg-white px-4 py-3 text-center text-sm font-bold text-teal-800 hover:bg-teal-50">
          ব্রাউজারে দেখে নিন →
        </a>
      </div>
    </section>
  );
}
