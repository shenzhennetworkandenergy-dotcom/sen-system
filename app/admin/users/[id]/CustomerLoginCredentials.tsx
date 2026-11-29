"use client";

import { useState, useTransition } from "react";
import type { CustomerCredentialsState } from "./actions";

export function CustomerLoginCredentials({
  username,
  usesPin,
  generate,
}: {
  username: string | null;
  usesPin: boolean;
  generate: () => Promise<CustomerCredentialsState>;
}) {
  const [state, setState] = useState<CustomerCredentialsState>({});
  const [pending, startTransition] = useTransition();
  const [copyStatus, setCopyStatus] = useState("");
  const { credentials } = state;
  const credentialLabel = usesPin ? "PIN" : "password";

  function generateCredentials() {
    if (!window.confirm(`Set a new ${credentialLabel} for this customer? It will replace their existing sign-in credential.`)) return;
    setCopyStatus("");
    startTransition(async () => {
      try {
        setState(await generate());
      } catch {
        setState({ error: `The request could not be completed. Generate a new ${credentialLabel} to try again.` });
      }
    });
  }

  async function copyCredentials(credentials: NonNullable<CustomerCredentialsState["credentials"]>) {
    try {
      await navigator.clipboard.writeText(`Username: ${credentials.username}\n${usesPin ? "PIN" : "Password"}: ${credentials.password}`);
      setCopyStatus("Login details copied.");
    } catch {
      setCopyStatus("Copy is unavailable. Select and copy the login details above.");
    }
  }

  return (
    <section id="customer-login" className="mt-6 rounded-2xl border bg-[var(--surface)] p-6" aria-labelledby="customer-login-title">
      <h2 id="customer-login-title" className="text-xl font-semibold">Customer login</h2>
      {username ? (
        <>
          <p className="mt-2 break-all text-sm">
            <span className="font-semibold">Email username</span> {username}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={generateCredentials}
            className="mt-4 rounded-lg bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-[var(--primary-foreground)] disabled:opacity-60"
          >
            {pending ? "Generating…" : `Generate username and ${credentialLabel}`}
          </button>
          {state.error ? <p className="mt-3 text-sm text-red-800" role="alert">{state.error}</p> : null}
          {credentials && !pending ? (
            <div className="mt-4 grid max-w-lg gap-3 rounded-xl border p-4" aria-label="New login details">
              <p className="text-sm font-semibold" role="status">Customer login ready</p>
              <dl className="grid gap-2 text-sm">
                <div><dt className="font-semibold">Username</dt><dd className="break-all">{credentials.username}</dd></div>
                <div><dt className="font-semibold">New {credentialLabel}</dt><dd><code className="break-all">{credentials.password}</code></dd></div>
              </dl>
              <p className="text-sm text-[var(--muted-text)]">Copy and share these details privately. The {credentialLabel} is shown here until you leave or reload this page.</p>
              <button
                type="button"
                onClick={() => void copyCredentials(credentials)}
                className="justify-self-start rounded-lg border px-3 py-2 text-sm font-semibold"
              >
                Copy login details
              </button>
              {copyStatus ? <p className="text-sm" role="status">{copyStatus}</p> : null}
            </div>
          ) : null}
        </>
      ) : (
        <p className="mt-2 text-sm text-[var(--muted-text)]">The customer needs a verified login email matching the profile.</p>
      )}
    </section>
  );
}
