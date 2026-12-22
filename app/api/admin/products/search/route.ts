import { hasPermission, isActiveEmployee, isAdmin } from "@/lib/auth/permissions";
import { getCurrentProfile } from "@/lib/auth/session";
import { getProductSuggestions } from "@/lib/inventory/products";
import { productSearchPattern } from "@/lib/inventory/product-suggestions";

export async function POST(request: Request) {
  const { profile } = await getCurrentProfile();
  if (!profile || profile.archived_at || !(isAdmin(profile) ||
      (isActiveEmployee(profile) && await hasPermission(profile.id, "products.view")))) {
    return new Response(null, { status: 403 });
  }

  const params = new URLSearchParams(await request.text());
  const field = (key: string) => params.get(key)?.trim().slice(0, 80);
  const q = field("q");
  if (!q || !productSearchPattern(q)) return new Response(null, { status: 400 });

  try {
    const result = await getProductSuggestions({
      q, category: field("category"), brand: field("brand"), type: field("type"),
      stock: field("stock"), status: field("status"),
    }, request.signal);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
