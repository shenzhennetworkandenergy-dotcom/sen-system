import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { shenzhenContext } from "@/lib/customers/shenzhen-server";
import { connected } from "@/lib/waqia/connected.mjs";
import { Panel } from "./Panel";

// Check the runtime feature flag and current administrator on every private request.
export const dynamic="force-dynamic";
export default async function Prices({ searchParams }:{ searchParams:Promise<{result?:string;q?:string;page?:string}> }) {
  if(!connected(process.env)) notFound();
  await shenzhenContext();
  const {result,q,page}=await searchParams;
  return <DashboardShell admin title="Branch pricing" subtitle="Products shared with Shenzhen, China">
    <Panel feedback={result} query={typeof q==="string"?q.trim().slice(0,120):""} page={Number(page)}/>
  </DashboardShell>;
}
