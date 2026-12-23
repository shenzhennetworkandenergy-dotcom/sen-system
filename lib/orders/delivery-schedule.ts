import { BANGLADESH_DISTRICTS } from "../customers/classification.ts";

export type DeliverySummary = {
  orderNumber: string;
  queuedAt: string;
  district: string | null;
  hasChallan: boolean;
  stockReleased: boolean;
  items: { id: string; name: string; quantity: number }[];
};

type Destination = Partial<Record<"district" | "district_code" | "city" | "region" |
  "address_line_1" | "address_line_2" | "country_code", string | null>>;

const names = new Map<string, string>();
for (const { name, code } of BANGLADESH_DISTRICTS) {
  names.set(name.toLowerCase(), name);
  names.set(code.toLowerCase(), name);
}
for (const [alias, district] of Object.entries({
  chittagong: "Chattogram", comilla: "Cumilla", barisal: "Barishal", jessore: "Jashore", bogra: "Bogura",
})) names.set(alias, district);
for (const name of ("বরগুনা বরিশাল ভোলা ঝালকাঠি পটুয়াখালী পিরোজপুর বান্দরবান ব্রাহ্মণবাড়িয়া চাঁদপুর চট্টগ্রাম কুমিল্লা কক্সবাজার ফেনী খাগড়াছড়ি লক্ষ্মীপুর নোয়াখালী রাঙ্গামাটি ঢাকা ফরিদপুর গাজীপুর গোপালগঞ্জ কিশোরগঞ্জ মাদারীপুর মানিকগঞ্জ মুন্সিগঞ্জ নারায়ণগঞ্জ নরসিংদী রাজবাড়ী শরীয়তপুর টাঙ্গাইল বাগেরহাট চুয়াডাঙ্গা যশোর ঝিনাইদহ খুলনা কুষ্টিয়া মাগুরা মেহেরপুর নড়াইল সাতক্ষীরা জামালপুর ময়মনসিংহ নেত্রকোনা শেরপুর বগুড়া চাঁপাইনবাবগঞ্জ জয়পুরহাট নওগাঁ নাটোর পাবনা রাজশাহী সিরাজগঞ্জ দিনাজপুর গাইবান্ধা কুড়িগ্রাম লালমনিরহাট নীলফামারী পঞ্চগড় রংপুর ঠাকুরগাঁও হবিগঞ্জ মৌলভীবাজার সুনামগঞ্জ সিলেট").split(" ")) {
  names.set(name.normalize(), name);
}

function districtIn(value?: string | null, street = false) {
  if (!value) return null;
  for (const part of value.normalize().toLowerCase().split(/[,;\n।]/).reverse()) {
    const cleaned = part.trim().replace(/\s+(bangladesh|বাংলাদেশ|bd)$/u, "")
      .replace(/[\s-]*[0-9০-৯]{4}$/u, "").replace(/\s+(district|জেলা)$/u, "")
      .replace(/^(district|জেলা)\s*[:–-]?\s*/u, "").trim();
    const words = cleaned.split(/\s+/);
    // Allow a district at the end of a free-form line, never a road prefix.
    for (const candidate of street ? [words.slice(-2).join(" "), words.at(-1)] : [cleaned]) {
      if (candidate && names.has(candidate)) return names.get(candidate)!;
    }
  }
  return null;
}

export function destinationDistrict(address: Destination | null) {
  if (!address || (address.country_code && !/^(bd|bangladesh)$/i.test(address.country_code))) return null;
  return districtIn(address.district) ?? districtIn(address.district_code) ?? districtIn(address.city)
    ?? districtIn(address.address_line_2, true) ?? districtIn(address.address_line_1, true) ?? districtIn(address.region);
}

type Scheduled = { id: string; occurrence_date: string; status: string; work_type: string };
export function groupSchedule<T extends Scheduled>(rows: T[], today: string, tomorrow: string, deliveries: Map<string, DeliverySummary>) {
  const completed = rows.filter(row => row.work_type === "PRODUCT_DELIVERY" && row.status === "COMPLETED");
  const active = rows.filter(row => row.work_type !== "PRODUCT_DELIVERY" || row.status !== "COMPLETED");
  const byNewest = (a: T, b: T) => {
    const left = deliveries.get(a.id), right = deliveries.get(b.id);
    if (left && right) return Date.parse(right.queuedAt) - Date.parse(left.queuedAt) || b.id.localeCompare(a.id);
    return Number(!!right) - Number(!!left);
  };
  const due = active.filter(row => row.occurrence_date === today).sort(byNewest);
  const overdue = active.filter(row => row.occurrence_date < today && row.status === "PENDING").sort(byNewest);
  const pending = due.filter(row => row.status === "PENDING").length;
  return {
    due, overdue, completed: completed.sort(byNewest), pending, totalPending: pending + overdue.length,
    tomorrow: active.filter(row => row.occurrence_date === tomorrow).sort(byNewest),
    upcoming: active.filter(row => row.occurrence_date > tomorrow),
  };
}
