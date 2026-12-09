import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/audit/log";

export async function GET() {
  const { profile, supabase } = await getCurrentProfile();
  if (profile) await writeAuditLog({ actorId: profile.id, actorRole: profile.role, action: "auth.logout", module: "auth", entityType: "profile", entityId: profile.id, targetProfileId: profile.id, description: "User signed out." });
  await supabase.auth.signOut({ scope: profile?.role === "customer" ? "local" : "global" });
  revalidatePath("/", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/employee", "layout");
  revalidatePath("/account", "layout");
  redirect("/");
}
