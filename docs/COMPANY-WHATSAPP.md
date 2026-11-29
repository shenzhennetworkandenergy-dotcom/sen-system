# Company WhatsApp

The ERP dashboard provides a composer and inbox for active administrators and employees explicitly granted `crm.send_whatsapp`. The API resolves permissions on every request, including after a grant is revoked. The WhatsApp grant is separate from ordinary CRM view and edit rights. Permission lookup failure denies access.

The sender is selected through the private server configuration after Meta onboarding. The dashboard displays the sender only after Meta confirms it matches the configured number.

Employee sends also preserve the existing customer business-category boundary: the recipient must match the saved phone number of an active, unarchived customer visible to that employee. The server resolves visibility afresh, and lookup failures deny sending. The new permission does not make other categories' customers accessible. Administrators can enter an international recipient directly.

The migration `202611240002_company_whatsapp_permission.sql` adds this sensitive permission to the CRM catalogue. The migration `202611240003_company_whatsapp_inbox.sql` creates a private inbox table. Database access is restricted to the server service role. The ERP rechecks permissions and customer visibility when loading the inbox.

The integration uses Meta's official Cloud API. It does not open WhatsApp Web, capture a WhatsApp session or automate the mobile application. The existing CRM WhatsApp follow-up workspace is unchanged.

## Connection

Keep all credentials in the server's private environment, never a `NEXT_PUBLIC_` variable or source control:

```dotenv
WHATSAPP_ENABLED=true
WHATSAPP_SEND_ENABLED=false
WHATSAPP_SEND_MODE=reply-only
WHATSAPP_ACCESS_TOKEN=<server-only system-user token>
WHATSAPP_PHONE_NUMBER_ID=<business phone number ID>
WHATSAPP_BUSINESS_NUMBER=<confirmed company number including country code>
WHATSAPP_GRAPH_API_VERSION=v27.0
WHATSAPP_ACCOUNT_ID=<WhatsApp Business account ID>
WHATSAPP_OUTBOX_DIR=<absolute private persistent directory outside the release>
```

`WHATSAPP_ENABLED` enables the read-only sender check. `WHATSAPP_SEND_ENABLED=true` and an absolute outbox path are required to send. The default mode is reply-only. It requires the live Inbox and an incoming text from the recipient in the previous 24 hours. The server rejects template requests in this mode. Only `WHATSAPP_SEND_MODE=full` enables approved templates and their read-only checks. Provision the writable outbox outside the release directory with the service account as owner, directory mode 0700 and files mode 0600. The journal stores request fingerprints and send outcomes.

Quotation and invoice actions look up the customer and show the document reference before sending. Draft quotations and draft sales can be sent for review. The ERP renders the same A4 document and filename used by Print / Save PDF, uploads the PDF to Meta and sends it as a document without a caption. Sending requires an open WhatsApp reply window and rechecks the current customer number. Previously sent printable links remain valid until they expire, subject to the existing document access checks.

Install Chrome or Chromium with its browser sandbox enabled on the ERP application server. If the binary is outside the usual installation paths, set `WHATSAPP_PDF_BROWSER_PATH` to its absolute path in the private runtime configuration. Rendering uses the ERP's loopback listener at `http://127.0.0.1:3000`. For a different port, set `WHATSAPP_PDF_RENDER_ORIGIN` to that loopback origin.

The business number must first be registered with Meta. If it is already used in the Business app, discuss the official coexistence onboarding flow and its account/device effects with the owner before making account changes. Never remove or migrate their existing number automatically. Configure the token's messaging permission and access to read the business phone. Full mode also requires template-reading access. Number, token, account and desk readiness still require owner setup/confirmation before a real send test.

Each send verifies Meta's actual sender number against the configured company number. The connection also requires Meta to return `is_on_biz_app: true` and `platform_type: CLOUD_API` for that phone ID, so a Cloud API-only number or a Business app-only number cannot be selected. Templates come from Meta (first 100 entries), with fresh approval and parameter checks before sending. The composer supports approved text templates with positional body parameters and static text headers or footers.

### Inbox

After applying the inbox migration, configure the account and phone IDs above and set the following on the server:

```dotenv
WHATSAPP_WEBHOOK_ENABLED=true
WHATSAPP_APP_SECRET=<Meta app secret>
WHATSAPP_WEBHOOK_VERIFY_TOKEN=<random server-only verification token>
```

Use the HTTPS callback `/api/webhooks/whatsapp` and subscribe the configured business account to the `messages` field. The callback verifies the raw message signature and checks both asset IDs before writing incoming text. Retries with the same WhatsApp message ID leave one inbox row. Leave history and contact imports off until the business has approved that access.

For an Inbox deployment with sending disabled, apply both migrations and provision the private server settings. Verify the sender with a read-only request. After the owner approves connecting the inbox, verify the HTTPS callback using Meta and subscribe only the intended business account. Confirm the send route reports `paused` and check the inbox using test data before enabling replies.

New customers created through Sales or Quotations are stored with a country-code phone number and their business category and district. Their names and numbers appear immediately in the ERP WhatsApp Contacts directory through the customer record. Recent chats group incoming texts by WhatsApp number. Contacts also lists active ERP customer numbers and administrator-saved contacts. Search accepts the saved name, ERP customer name, company or phone number. The same normalized number links automatically when it matches a single active ERP customer. The administrator can save a contact name and explicitly link an alternate or shared number to the intended ERP customer. Employees continue to see and reply only within their assigned customer categories.

An administrator can review and import a vCard (.vcf) file exported from the phone's Contacts app. Conflicting phone names are flagged, and existing saved contacts keep their current name and link. Standard Inbox receiving stores new incoming texts. Historical mobile chats, mobile-app outbound echoes and attachments require separate integration.

From a recognized customer's chat, staff with quotation access can open the quotation form with that customer selected. The price lookup inserts a chosen public catalogue price into the reply composer for review.

### Automatic catalogue price replies

After applying `202611260001_company_whatsapp_customer_inbox.sql`, set the private runtime flag `WHATSAPP_AUTO_PRICE_REPLIES=true` to enable automatic price replies. The ordinary send flags and the Inbox must already be active. A new incoming text from a recognized contact can get one reply when it explicitly asks for the price and matches one active public catalogue product with an exact model, SKU, or hard-drive capacity and one BDT price. Unknown or ambiguous requests remain in Recent chats for staff. Formal quotations use the ordinary quotation workflow.

Automatic replies use the existing durable send journal. A signed webhook retry leaves one incoming row and cannot send a second reply. The conversation displays automatic replies after Meta accepts them.

## Sending behavior

- Free-form messages are limited to the provider's 24-hour customer service window. Meta provides a [monthly free allowance](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/#free-tier-of-monthly-service-messages) for service replies. Meta stops delivering replies once the allowance is used if there is no payment method on the account.
- Only send to recipients who have agreed to receive the business's messages.
- The button waits for the explicit user action. Page loads only check the connection and read templates.
- Duplicate requests are blocked by an atomic persistent journal, including concurrent requests and process restarts. A previous accepted request returns its existing message ID.
- There are no automatic POST retries. An interrupted/ambiguous result remains unresolved and cannot be silently resent with the same request ID.
- “Accepted by WhatsApp” means the provider accepted the API request. It does not mean delivered or read; this module has no delivery webhook.
- Rejected messages retain their text for review. Start a new message after correcting an error. An unresolved send requires checking the business account first.

## Validation

Run `node --test --experimental-strip-types tests/company-whatsapp.test.mts`, TypeScript, targeted ESLint and a production build. Unit tests use injected provider responses and temporary journals. Browser tests may simulate provider responses only inside the test runner; there is no application-level mock send switch or fake success in production. A real end-to-end send requires the owner's approved test recipient and securely configured Meta account. Never record actual tokens, OTPs or passwords in test reports.

Official references checked 2026-11-23:

- https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/text-messages
- https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages
- https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users
