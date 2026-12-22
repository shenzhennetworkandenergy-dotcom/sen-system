import "server-only";
import { accountRolesForPortal, isAccountPortal } from "@/lib/auth/portals";
import { rankUsers, type DirectoryUser } from "@/lib/customers/user-search";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const allowedStatuses = new Set(["active", "suspended", "disabled"]);
export type UserFilters = { q?: string; role?: string; status?: string; category?: string; district?: string; classification?: string };

export async function listUsers(params: UserFilters, first: number, size: number, signal?: AbortSignal) {
  const portal = isAccountPortal(params.role) ? params.role : null;
  const supabase = createSupabaseAdminClient();
  const categoryFilter = String(params.category ?? "").trim().toLowerCase();
  const districtFilter = String(params.district ?? "").trim().toLowerCase();
  const classificationFilter = params.classification === "classified" || params.classification === "unclassified" ? params.classification : "";
  let classificationIds: string[] | null = null;
  let excludedClassificationIds: string[] = [];
  if (categoryFilter) {
    const { data } = await supabase.from("customer_business_category_assignments").select("customer_profile_id,customer_business_categories!inner(slug)").eq("customer_business_categories.slug", categoryFilter);
    classificationIds = (data ?? []).map((item) => item.customer_profile_id);
  }
  if (districtFilter) {
    const { data } = await supabase.from("customer_classifications").select("customer_profile_id").eq("district_code", districtFilter);
    const ids = (data ?? []).map((item) => item.customer_profile_id);
    classificationIds = classificationIds === null ? ids : classificationIds.filter((id) => ids.includes(id));
  }
  if (classificationFilter) {
    const { data } = await supabase.from("customer_business_category_assignments").select("customer_profile_id");
    const classifiedIds = [...new Set((data ?? []).map((item) => item.customer_profile_id))];
    if (classificationFilter === "classified") classificationIds = classificationIds === null ? classifiedIds : classificationIds.filter((id) => classifiedIds.includes(id));
    else excludedClassificationIds = classifiedIds;
  }
  let query = supabase.from("profiles").select("id,email,full_name,phone,alternate_phone,company_name,address_line,city,region,postal_code,country,role,status,created_at,updated_at,billing:customer_billing_identities!customer_billing_identities_profile_id_fkey(main,personal)", { count: "exact" }).is("archived_at", null);
  if (portal) query = query.in("role", accountRolesForPortal(portal));
  if (classificationFilter === "unclassified" && portal !== "customer") query = query.eq("role", "customer");
  if (excludedClassificationIds.length) query = query.not("id", "in", `(${excludedClassificationIds.join(",")})`);
  if (params.status && allowedStatuses.has(params.status)) query = query.eq("status", params.status);
  if (classificationIds !== null) query = query.in("id", classificationIds);
  if (signal) query = query.abortSignal(signal);
  const term = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  if (!term) {
    const { data, count, error } = await query.order("updated_at", { ascending: false }).order("id").range(first, first + size - 1);
    return { data: data as unknown as DirectoryUser[] | null, count, error };
  }

  // Match across the filtered directory before slicing, including personal billing names on later pages.
  const ordered = query.order("id");
  const rows: DirectoryUser[] = [];
  do {
    const { data, count, error } = await ordered.range(rows.length, rows.length + 249);
    if (error) return { data: null, count: 0, error };
    rows.push(...data as unknown as DirectoryUser[]);
    if (!data.length || rows.length >= (count ?? 0)) break;
  } while (true);
  const matches = rankUsers(rows, term);
  return { data: matches.slice(first, first + size), count: matches.length, error: null };
}
