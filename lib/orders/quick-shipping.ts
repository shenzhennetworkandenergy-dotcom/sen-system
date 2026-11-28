import { BANGLADESH_DISTRICTS } from "@/lib/customers/classification";
import { checkoutPhoneOptions } from "./checkout-contact";
import { optionalString, requiredString } from "./validation";

export const DEFAULT_SHIPPING_DISTRICT = "DHA";
export const SHIPPING_ADDRESS_LENGTH = 240;

export function shippingContact(profile: { full_name: string | null; phone: string | null }) {
  return {
    name: profile.full_name?.trim() ?? "",
    phone: checkoutPhoneOptions([profile.phone ?? ""])[0] ?? "",
  };
}

export function quickShippingAddress(form: FormData, contact: { name: string; phone: string }) {
  const code = optionalString(form, "district", 60) ?? DEFAULT_SHIPPING_DISTRICT;
  const district = BANGLADESH_DISTRICTS.find((item) => item.code === code);
  if (!district) throw new Error("Invalid shipping district.");

  const phone = contact.phone || checkoutPhoneOptions([requiredString(form, "shipping_phone", 40)])[0];
  if (!phone) throw new Error("Enter a valid shipping phone number.");
  const area = optionalString(form, "delivery_area", SHIPPING_ADDRESS_LENGTH) ?? "";
  return {
    recipient_name: contact.name.slice(0, 160) || requiredString(form, "shipping_name", 160),
    phone,
    address_line_1: area,
    city: district.name,
    country_code: "BD",
    delivery_instructions: area ? null : "Confirm the delivery address by phone before dispatch.",
  };
}
