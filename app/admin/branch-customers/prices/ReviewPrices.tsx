"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// Next may render the post-create redirect through its private server address.
// Ask again from the browser's actual host, leaving all host and role checks intact.
export function ReviewPrices() {
  const router = useRouter();
  const requested = useRef(false);
  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    router.refresh();
  }, [router]);
  return null;
}
