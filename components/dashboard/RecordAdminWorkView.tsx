"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { recordAdminWorkView, type AdminWorkModule } from "@/app/admin/activity/work-view-actions";

export function RecordAdminWorkView({ module, id, messageAt = null }: {
  module: AdminWorkModule;
  id: string;
  messageAt?: string | null;
}) {
  const router = useRouter();

  useEffect(() => {
    let sent = false;
    let active = true;
    function recordVisibleView() {
      if (sent || document.visibilityState !== "visible") return;
      sent = true;
      void recordAdminWorkView(module, id, messageAt).then((changed) => {
        if (active && changed) router.refresh();
      }).catch(() => { sent = false; });
    }
    recordVisibleView();
    document.addEventListener("visibilitychange", recordVisibleView);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", recordVisibleView);
    };
  }, [module, id, messageAt, router]);

  return null;
}
