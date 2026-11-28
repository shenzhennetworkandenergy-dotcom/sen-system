import "server-only";

export function customerPhoneAuthEnabled() {
  return process.env.SEN_CUSTOMER_PHONE_AUTH_ENABLED === "true";
}
