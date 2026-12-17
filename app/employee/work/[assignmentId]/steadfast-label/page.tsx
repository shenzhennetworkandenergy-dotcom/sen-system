import bwipjs from "bwip-js";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/inventory/PrintButton";
import { siteConfig } from "@/config/site";
import { requireProfile } from "@/lib/auth/session";
import { getAssignedLabel } from "@/lib/orders/steadfast-parcels";
import { parcelFields } from "@/lib/orders/steadfast-booking";

export const dynamic = "force-dynamic";

export default async function ParcelLabelPage({ params }: { params: Promise<{ assignmentId: string }> }) {
  const { profile } = await requireProfile(["employee"]);
  const { assignmentId } = await params;
  const label = await getAssignedLabel(profile.id, assignmentId);
  if (!label) notFound();
  const { parcel, consignment, tracking, weight, demo } = label;
  const merchant = demo ? "DEMO" : process.env.STEADFAST_MERCHANT_ID?.trim();
  const [barcode, qr] = await Promise.all([
    bwipjs.toBuffer({ bcid: "code39", text: consignment, scale: 4, height: 9, includetext: false, paddingwidth: 15 }),
    QRCode.toDataURL(consignment, { errorCorrectionLevel: "M", margin: 4, width: 290 }),
  ]);
  const printed = new Date().toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "short", timeStyle: "short" });
  const items = Array.from(parcel.items ?? "");
  return <main className="min-h-screen bg-slate-100 px-2 py-6 text-black print:min-h-0 print:bg-white print:p-0"
    data-print-file-name={`SEN-Steadfast-${consignment}.pdf`}>
    <style>{`
      @media print { @page { size: 100mm 150mm; margin: 0; } body { margin: 0 !important; } }
      .parcel-label { min-height: 100mm; font: 10pt/1.25 Arial, sans-serif; width: 100mm; max-width: 100%; padding: 4mm; overflow-wrap: anywhere; }
      .parcel-label dl { display: grid; grid-template-columns: 18mm 1fr; gap: 1.2mm 1mm; align-items: baseline; }
      .parcel-label dt { font-size: 8pt; text-transform: uppercase; }
      .parcel-label dd { font-weight: bold; }
    `}</style>
    <div className="mx-auto mb-4 flex max-w-[100mm] flex-wrap items-center justify-between gap-2 print:hidden">
      <PrintButton label="Print label" />
      <a href={`/employee/work/${assignmentId}/steadfast-label/pdf`} download className="font-semibold text-blue-800">Download PDF</a>
    </div>
    <article className="parcel-label mx-auto bg-white shadow-sm print:shadow-none">
      {demo && <p className="mb-2 border-2 border-black py-1 text-center font-bold">DEMO · DO NOT SHIP</p>}
      <div className="flex items-center justify-between gap-2 border-b border-black pb-2">
        <strong>{siteConfig.company.fullName}</strong>
        {merchant && <span className="text-right text-[8pt]">Merchant ID<br />{merchant}</span>}
      </div>
      {/* Both symbols encode only the numeric consignment ID. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={"data:image/png;base64," + barcode.toString("base64")} alt="Code 39 consignment barcode"
        className="mx-auto mt-3 h-[12mm] w-full" />
      <p className="text-center text-[13pt] font-bold tracking-widest">{consignment}</p>
      <div className="my-2 flex items-center gap-1 border-y border-black py-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="Consignment QR code" width={90} height={90} className="w-[23mm] shrink-0" />
        <dl className="min-w-0 text-[9pt]">
          <dt>Invoice</dt><dd>{parcel.invoice}</dd>
          <dt>Tracking</dt><dd>{tracking}</dd>
          <dt>Delivery</dt><dd>Home</dd>
          <dt>Weight</dt><dd>{weight} kg</dd>
        </dl>
      </div>
      <dl className="text-[9pt]">
        <dt>Name</dt><dd>{parcel.name}</dd>
        <dt>Phone</dt><dd className="text-[12pt]">{parcelFields(parcel)?.recipient_phone ?? parcel.phone}</dd>
        <dt>Address</dt><dd>{parcel.address}</dd>
        <dt>Items</dt><dd>{items.length > 105 ? items.slice(0, 90).join("") + "… (see challan)" : parcel.items}</dd>
      </dl>
      <div className="my-3 flex items-center justify-between border-2 border-black p-2 font-bold">
        <span>PAID IN FULL · COLLECT</span><span className="text-[13pt]">৳ 0</span>
      </div>
      <div className="flex items-center justify-between text-[8pt]">
        <span>Printed {printed} · Bangladesh</span><strong>Steadfast Courier</strong>
      </div>
    </article>
  </main>;
}
