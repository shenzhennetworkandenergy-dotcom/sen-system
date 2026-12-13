type DeliveryHandoff = {
  assignmentId: string;
  requestId: string;
  requestStatus: string;
  cancelled: boolean;
};

export function EpsDeliveryHandoff({ delivery, fromStockOut = false }: {
  delivery: DeliveryHandoff;
  fromStockOut?: boolean;
}) {
  const taskPath = `/employee/work/${delivery.assignmentId}`;
  const documentPath = `${taskPath}/delivery-challan`;
  return <section aria-label="Paid EPS delivery" className="my-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
    <h2 className="font-bold text-emerald-950">EPS payment confirmed</h2>
    <p className="mt-1 text-sm text-emerald-900">
      {delivery.cancelled ? "Delivery cancelled."
        : delivery.requestStatus === "fully_released" ? "Stock released. Use the challan for delivery."
        : "Call the recipient and complete Stock Out before delivery."}
    </p>
    {!delivery.cancelled && <div className="mt-3 flex flex-wrap gap-2 text-sm font-semibold">
      {fromStockOut
        ? <a href={taskPath} className="rounded-lg border bg-white px-3 py-2">Open delivery task</a>
        : <a href={`/employee/inventory/stock-out/${delivery.requestId}`} className="rounded-lg bg-emerald-800 px-3 py-2 text-white">Open Stock Out</a>}
      <a href={documentPath} className="rounded-lg border bg-white px-3 py-2">View delivery challan</a>
      <a href={`${documentPath}/pdf`} className="rounded-lg border bg-white px-3 py-2">Download challan PDF</a>
    </div>}
  </section>;
}
