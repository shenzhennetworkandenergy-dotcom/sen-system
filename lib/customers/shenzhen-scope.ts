export const customerPath = "/admin/branch-customers";
export const site = "CN-SZ-WAQIA-01";
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export type Session = {
  user: {id: string; app_metadata?: { [key: string]: unknown }} | null;
  profile: {id: string; role: string; accountRole?: string; status: string;
    archived_at: string | null; full_name: string | null} | null;
};

// Only a primary SEN administrator acting in the central admin portal.
export function hqActor({user,profile}: Session) {
  if (!user || !profile || !uuid.test(user.id) || user.id !== profile.id ||
      user.app_metadata?.powersemi_username || profile.accountRole !== "admin" ||
      profile.role !== "admin" || profile.status !== "active" || profile.archived_at !== null) return null;
  return { id: user.id, label: profile.full_name || "SEN admin", site };
}

export function centralOrigin(host: string | null, env: Record<string,string | undefined>) {
  if (env.SEN_SHENZHEN_CUSTOMERS !== "central-admin") return null;
  if (env.NODE_ENV === "production" && !env.SEN_SHENZHEN_TEST_DIR &&
      (host === "www.sen.com.bd" || host === "sen.com.bd")) return "https://" + host;
  if (env.NODE_ENV === "development" && host === "usd.localhost:46330" && env.SEN_WAQIA_USD_OFFICE === "admin-v1" &&
      env.SEN_WAQIA_CONNECTED === "local-only" && env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:46331" &&
      env.SEN_SHENZHEN_TEST_DIR?.includes("sen-sz-connected-")) return "http://" + host;
  if (env.NODE_ENV === "development" && host === "sen.localhost:46320" && env.SEN_WAQIA_CATALOGUE === "public-v1" &&
      env.SEN_WAQIA_CONNECTED === "local-only" && env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:46321" &&
      env.SEN_SHENZHEN_TEST_DIR?.includes("sen-sz-connected-")) return "http://" + host;
  if (env.NODE_ENV === "development" && host === "sen.localhost:46300" && env.SEN_WAQIA_CONNECTED === "local-only" &&
      env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:46301" && env.SEN_SHENZHEN_TEST_DIR?.includes("sen-sz-connected-")) return "http://" + host;
  if (env.NODE_ENV === "development" && host === "sen.localhost:46190" &&
      env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:46191" && env.SEN_SHENZHEN_TEST_DIR) return "http://" + host;
  return null;
}

export type Contact = {
  id: string; name: string; email: string; phone: string; company: string;
  business: string; category: string; sen_id: string | null; follow: string;
  archived: number; revision: number; updated: string;
};
export type Quote = {
  id: string; product: string; quantity: number; unit: number; expires: string;
  state: "reviewing" | "approved" | "quoted" | "accepted" | "declined" | "rejected";
  order_ref: string; created: string;
};
export type Activity = {actor_name:string; action:string; message:string; at:string};
export type Detail = {contact:Contact; quotes:Quote[]; history:Activity[]; more:boolean; today:string};
export type DirectoryRow = Pick<Contact,"id"|"name"|"company"|"business"|"archived"|"follow"> &
  { linked:number; contact:string; open:number };
export type Listing = {
  today:string; rows:DirectoryRow[]; total:number; follow:number; overdue:number;
  open:number; archived:number; matches:number; page:number; pages:number;
};
export type Fields = Record<string,string>;
export const filters = ["all","follow","open","archived"] as const;
export function money(fen:number) {
  return "CNY "+Math.floor(fen/100).toLocaleString("en-US")+"."+String(fen%100).padStart(2,"0");
}
