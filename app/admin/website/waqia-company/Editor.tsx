"use client";

import { useState } from "react";

import { companyPath, quotationPath, type Company, type Employee } from "@/lib/waqia-usd/office-model";
import s from "../../waqia-usd/office.module.css";

type Props = { info: Company; employees: Employee[]; manager: string; image: string };
async function post(payload: unknown) {
  const res = await fetch(companyPath + "/update", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
export default function Editor({ employees, info, manager, image }: Props) {
  const [person, setPerson] = useState(manager),
    [revision, setRevision] = useState(info.revision);
  const [stored, setStored] = useState(image),
    [upload, setUpload] = useState<string>();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const preview = upload ?? stored;
  async function choose(id: string) {
    if (upload !== undefined && !window.confirm("Discard the unsaved signature change?")) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await post({ op: "signature", manager: id });
      setStored(result.image);
      setUpload(undefined);
      setPerson(id);
    } catch {
      setMessage("Could not load this signature. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  function load(file?: File) {
    if (!file || !person || busy) return;
    setMessage("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2097152) {
      setMessage("Choose a PNG, JPEG or WebP file up to 2 MB.");
      return;
    }
    const reader = new FileReader();
    setBusy(true);
    reader.onload = () => setUpload(String(reader.result));
    reader.onerror = () => setMessage("This image could not be read.");
    reader.onloadend = () => setBusy(false);
    reader.readAsDataURL(file);
  }
  return (
    <div className={s.desk}>
      <div className={s.toolbar}>
        <a href="/admin/website">← Public Website</a>
        <a href={quotationPath}>Create USD Quotation →</a>
      </div>
      <form
        method="post"
        className={s.stack}
        onChange={() => setMessage("")}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const data = new FormData(e.currentTarget);
          setBusy(true);
          setMessage("");
          try {
            const result = await post({
              op: "save",
              info: {
                address: data.get("address"),
                phone: data.get("phone"),
                email: data.get("email"),
                manager: person,
                revision,
              },
              image: upload,
            });
            setStored(result.image);
            setRevision(result.info.revision);
            setUpload(undefined);
            setMessage("Saved. The contact page and new quotations use these details.");
          } catch (err) {
            const reason = err instanceof Error ? err.message : "";
            setMessage(
              reason === "stale"
                ? "Settings changed. Reload before saving."
                : reason === "image"
                  ? "Invalid signature. Choose a smaller PNG, JPEG or WebP."
                  : "Could not save. Check the contact details and manager.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className={s.columns}>
          <section className={s.card}>
            <h2>Shenzhen office</h2>
            <p>
              Shown on the USD website and on new quotations. Existing documents keep their original details.
            </p>
            <label>
              Full address
              <textarea required name="address" rows={4} maxLength={300} defaultValue={info.address} />
            </label>
            <label>
              Email
              <input required name="email" type="email" maxLength={150} defaultValue={info.email} />
            </label>
            <label>
              Phone with country code
              <input required name="phone" type="tel" maxLength={35} defaultValue={info.phone} />
            </label>
          </section>
          <section
            className={s.card}
            onPaste={(e) => {
              const file = e.clipboardData.files[0];
              if (file) {
                e.preventDefault();
                load(file);
              }
            }}
          >
            <h2>Authorized Signature</h2>
            <label>
              Manager Sales
              <select
                aria-label="Manager Sales"
                value={person}
                disabled={busy}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">No manager assigned</option>
                {employees.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {!person && (
              <p role="status">
                {info.manager ? "No active manager selected. " : ""}Select an active SEN employee to add a
                signature.
              </p>
            )}
            <div className={s.paste} tabIndex={0} aria-label="Paste signature">
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- private inline signature, never put data URLs in image diagnostics
                <img
                  alt="Signature preview"
                  width={230}
                  height={72}
                  style={{ objectFit: "contain", height: "auto", maxHeight: 85 }}
                  src={preview}
                />
              ) : (
                <b>{person ? "No signature on file" : "Signature preview"}</b>
              )}
              {person && <p>Click here and paste an image with Ctrl+V or ⌘V.</p>}
            </div>
            <label>
              Upload signature
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={!person || busy}
                onChange={(e) => {
                  load(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <p>PNG, JPEG or WebP up to 2 MB. Only used on quotations for this manager.</p>
            {preview && (
              <button
                type="button"
                className={s.secondary}
                disabled={busy}
                onClick={() => {
                  setUpload("");
                  setMessage("");
                }}
              >
                Remove signature
              </button>
            )}
          </section>
        </fieldset>
        <div className={s.toolbar}>
          <span role="status">{message || (upload !== undefined ? "Unsaved signature change" : "")}</span>
          <button className={s.primary} disabled={busy}>
            Save Waqia settings
          </button>
        </div>
      </form>
    </div>
  );
}
