import Image from "next/image";
import type { ReactNode } from "react";

// A decorative waterfront. It stays behind the welcome text and has no network dependencies.
function Waterfront() {
  const blocks = [
    [0, 158, 33], [39, 137, 23], [67, 164, 35], [107, 123, 27], [140, 154, 19],
    [165, 114, 28], [200, 149, 24], [230, 135, 24], [259, 144, 31], [295, 107, 17],
    [320, 129, 28], [353, 137, 18], [378, 99, 31], [415, 148, 27], [448, 120, 29],
  ];
  return <svg aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 w-full" viewBox="0 0 460 260" fill="none">
    <defs>
      <linearGradient id="sen-glass" x2="0.8" y2="1">
        <stop stopColor="#15aada" stopOpacity=".65"/><stop offset="1" stopColor="#083067"/>
      </linearGradient>
      <linearGradient id="sen-water" x2="0" y2="1">
        <stop stopColor="#24ddff" stopOpacity=".48"/><stop offset="1" stopColor="#0b7bb7" stopOpacity="0"/>
      </linearGradient>
      <pattern id="sen-lights" patternUnits="userSpaceOnUse" width="6" height="6">
        <path stroke="#9cfaff" strokeOpacity=".55" d="M0 0h3"/>
      </pattern>
      <radialGradient id="sen-node"><stop stopColor="white"/><stop offset=".26" stopColor="#67f9ff"/><stop offset="1" stopColor="#08d6ff" stopOpacity="0"/></radialGradient>
    </defs>
    <path d="M0 140q26 1 44-13l28 8 44-24 30 13 60-28 43 18 30-12 39 7 46-29 18 10 57-29 27 2v127H0Z" fill="#1b8fc0" opacity=".19"/>
    {blocks.map(([x,y,w])=><g key={x}>
      <path d={`M${x} ${y}h${w}V187H${x}Z`} fill="url(#sen-glass)" stroke="#4dd4fa" strokeWidth=".55" />
      <path d={`M${x+3} ${y+3}h${w-7}V186H${x+3}Z`} fill="url(#sen-lights)"/>
      <rect x={x} y={190} width={w} height={(190-y)*.68} fill="url(#sen-water)" opacity=".55"/>
    </g>)}
    <g strokeLinejoin="round" strokeWidth=".9" stroke="#72eaff">
      <path d="M71 187V101L96 78V187ZM127 187V96l17-9 11 7v93M257 187V82l13-10 11 7v108M348 187V79l23-17v125" fill="url(#sen-glass)"/>
      <path d="M178 187l7-111 17-51 16 51 8 111ZM305 187L310 86Q321 64 333 57l5 130Z" fill="url(#sen-glass)"/>
      <path d="M202 12v175m-24 0 24-162 24 162m-33-109-6 109m24-109 6 109M317 187l4-109m9-10 1 119M144 88v99" opacity=".8"/>
      <path d="M0 188h460M30 195h105m17 4h40m43-4h166m-203 10h59m-152 3h55m145-4h64m-191 13h30m103 5h53" opacity=".65"/>
    </g>
    <path d="M0 151Q82 51 185 79T360 120Q430 102 465 36M-5 47q112 5 190 32t120 62t162 0M0 184 Q141 47 325 67T475 137" stroke="#64edff" strokeWidth="1" opacity=".63"/>
    {[[51,107],[111,66],[185,79],[235,69],[305,141],[325,67],[360,120],[416,92],[449,62]].map(([cx,cy])=>
      <g key={cx}><circle cx={cx} cy={cy} r="10" fill="url(#sen-node)" /><circle cx={cx} cy={cy} r="2.3" fill="white"/></g>)}
  </svg>;
}

export function SignInShell({ children, company }: { children: ReactNode; company?: { logo: string; name: string; zh: boolean } }) {
  return <main className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_15%_25%,#dfeefa,transparent_60%),linear-gradient(125deg,#f9fbff,#edf6fb)] px-4 py-6 text-slate-900 [color-scheme:light] sm:p-8">
    <div className="grid w-full max-w-[460px] overflow-hidden rounded-[26px] bg-white shadow-[0_25px_75px_-24px_rgba(8,39,79,.26)] ring-1 ring-slate-900/5 md:max-w-[940px] md:grid-cols-[.98fr_1.02fr]">
      <section className="relative isolate flex items-center gap-4 overflow-hidden bg-[radial-gradient(ellipse_at_83%_81%,#047ba4,transparent_62%),linear-gradient(142deg,#071832,#11396b)] px-6 py-7 text-white md:min-h-[560px] md:flex-col md:items-start md:gap-6 md:p-10 lg:p-12">
        <div className="z-10 size-16 shrink-0 overflow-hidden rounded-2xl bg-white p-1 shadow-md md:size-[88px] md:rounded-[22px]">
          <Image src={company?.logo ?? "/brand/sen-official-logo.png"} alt={company?.name ?? "SEN"} width={144} height={144} className="h-full w-full object-contain" loading="eager" />
        </div>
        <h1 className="relative z-10 text-[clamp(1.1rem,5vw,1.5rem)] font-bold leading-[1.2] tracking-tight md:text-[clamp(1.75rem,3.55vw,2.25rem)]">
          <span className="mb-1 block text-sm font-medium tracking-normal text-cyan-100 md:mb-3 md:text-xl">{company?.zh ? "欢迎登录" : "Welcome to"}</span>
          {company ? company.name : <>Shenzhen Energy<br /> and Networks</>}
        </h1>
        <div className="hidden md:block"><Waterfront /></div>
      </section>
      <section data-inline-sign-in className="flex min-w-0 flex-col justify-center px-6 py-9 sm:px-10 sm:py-12 lg:px-14">
        {children}
      </section>
    </div>
  </main>;
}
