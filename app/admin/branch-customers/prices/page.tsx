import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/Shell";
import { shenzhenContext } from "@/lib/customers/shenzhen-server";
import { localOnly } from "@/lib/waqia/connected.mjs";
import { Panel } from "./Panel";

export default async function Prices({ searchParams }:{ searchParams:Promise<{result?:string}> }) {
  if(!localOnly(process.env)) notFound();
  await shenzhenContext();
  return <DashboardShell admin title="Branch pricing" subtitle="Products shared with Shenzhen, China">
    <Panel feedback={(await searchParams).result}/>
  </DashboardShell>;
}
