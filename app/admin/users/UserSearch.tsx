"use client";

import { DirectorySearch } from "@/components/dashboard/DirectorySearch";
import type { UserSuggestion } from "@/lib/customers/user-search";
import { isAccountPortal, portalLabels } from "@/lib/auth/portals";

export function UserSearch({ initialValue }: { initialValue: string }) {
  return <DirectorySearch<UserSuggestion> resource="users" initialValue={initialValue} placeholder="Name, company, email or phone">
    {user => <>
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-950 font-bold text-white">
        {user.title.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1 text-xs leading-5 text-slate-600 [overflow-wrap:anywhere]">
        <span className="block text-sm font-bold text-blue-950">{user.title}</span>
        {user.contact && <span className="block">Contact · {user.contact}</span>}
        {user.personal && <span className="block">Personal · {user.personal}</span>}
        {user.email && <span className="block">{user.email}</span>}
        <span className="block">{user.phone}</span>
      </span>
      <span className="self-start text-right text-[11px] font-semibold text-blue-700">
        {isAccountPortal(user.role) ? portalLabels[user.role] : user.role}
        {user.status !== "active" && <span className="block capitalize text-amber-800">{user.status}</span>}
      </span>
    </>}
  </DirectorySearch>;
}
