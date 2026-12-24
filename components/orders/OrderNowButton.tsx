import Image from "next/image";
import type { ComponentPropsWithoutRef } from "react";

export function OrderNowButton({
  attara = false,
  type = "submit",
  className = "",
  ...props
}: ComponentPropsWithoutRef<"button"> & {attara?: boolean}) {
  if(attara)return <button {...props} type={type} className={"aa-order "+className} aria-label="Order Now">
    <Image src="/assets/order-now.png" width={1500} height={1500} alt="Order Now" unoptimized />
  </button>;
  return (
    <button
      {...props}
      type={type}
      aria-label="এখনই অর্ডার করুন"
      className={`flex w-full cursor-pointer items-center justify-center rounded-xl px-2 py-1 transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <Image src="/payments/order-now-bn.webp" alt="" width={1500} height={762} unoptimized className="h-auto w-full max-w-56" />
    </button>
  );
}
