import { BANGLADESH_DISTRICTS } from "@/lib/customers/classification";
import { DEFAULT_SHIPPING_DISTRICT, SHIPPING_ADDRESS_LENGTH } from "@/lib/orders/quick-shipping";

const field = "mt-1 w-full rounded-lg border bg-white p-3 font-normal text-slate-950";

export function QuickShippingFields({ name, phone }: { name: string; phone: string }) {
  return (
    <div className="grid gap-3">
      {name ? null : (
        <label className="text-sm font-semibold">Recipient name
          <input name="shipping_name" autoComplete="shipping name" maxLength={160} required className={field} />
        </label>
      )}
      {phone ? null : (
        <label className="text-sm font-semibold">Phone number
          <input name="shipping_phone" type="tel" autoComplete="shipping tel" maxLength={40} required className={field} />
        </label>
      )}
      <label className="text-sm font-semibold">Area or full address (optional)
        <textarea name="delivery_area" rows={2} maxLength={SHIPPING_ADDRESS_LENGTH} autoComplete="shipping street-address" className={field} />
      </label>
      <label className="text-sm font-semibold">District
        <select name="district" defaultValue={DEFAULT_SHIPPING_DISTRICT} autoComplete="shipping address-level2" className={field}>
          {BANGLADESH_DISTRICTS.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
    </div>
  );
}
