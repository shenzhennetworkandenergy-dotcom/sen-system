import { listUsers } from "@/app/admin/users/directory";
import { getCurrentProfile } from "@/lib/auth/session";
import { userSuggestion } from "@/lib/customers/user-search";

export async function POST(request: Request) {
  const { profile } = await getCurrentProfile();
  if (profile?.role !== "admin" || profile.status !== "active" || profile.archived_at) {
    return new Response(null, { status: 403 });
  }
  const params = new URLSearchParams(await request.text());
  const field = (name: string) => params.get(name)?.trim().slice(0, 80);
  const q = field("q");
  if (!q) return new Response(null, { status: 400 });
  const { data, count, error } = await listUsers({
    q, role: field("role"), status: field("status"), category: field("category"),
    district: field("district"), classification: field("classification"),
  }, 0, 20, request.signal);
  if (error) return new Response(null, { status: 503 });
  return Response.json({ users: data?.map(userSuggestion), total: count }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
