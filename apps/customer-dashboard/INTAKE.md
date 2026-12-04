# Prospect intake and follow-up

## Setup and workflow

1. Start the Customer Dashboard using its README. Demo mode seeds an enabled, token-addressed form for the fictional organization; shared mode starts disabled. Sign in as an administrator, create the intended organization/property and scoped Coordinator users, then open **Prospects & relationships → Intake routing & targets**. Select routing and review/response windows explicitly.
2. Copy the complete **Open prospect inquiry form** URL, including `?form=…`. Configure it as Social Studio's **Customer inquiry form URL**. The draft editor's **Add prospect inquiry link** action previews and inserts source/medium/campaign/post tags only on request. An edited approved draft needs review again.
3. A prospect submits business/contact information, inquiry details, referral source, permission to respond and customer-reported urgency. Urgency is **not** staff priority or emergency dispatch. No AI evaluates it. The receipt provides a reference and actual acknowledgment status.
4. The server assigns the least-loaded eligible dedicated Coordinator, then a scoped administrator fallback. If nobody qualifies it records **Needs assignment**. Staff see an urgency review queue, review the request, choose priority and response window, and record their reasoning.
5. The coordinator opens the case, records a call/email/meeting/note and outcome, and can reschedule or complete the internal follow-up. Rescheduling requires a reason; previous dates remain in history. A failed call does not become successful contact. An email awaiting reply can count as a human response while remaining unsuccessful contact. An automated receipt never counts as a human response.
6. Download a scoped CSV for business call follow-up. Choose unsuccessful attempts or closed/Lost prospects explicitly; closed records are excluded by default. Do-not-contact records are always excluded. Exported spreadsheet formulas are neutralized. Treat downloads as customer data and retain only as needed.

## Dates and escalation

Defaults are **2 elapsed hours for initial staff review**, **24 elapsed hours for routine response**, and **12 elapsed hours for time-sensitive/urgent requests pending staff assessment**. A staff reviewer chooses an allowed response window (1, 4, 12, 24 or 48 hours) measured from original receipt. These clocks include nights/weekends and are internal targets, not guarantees or legal deadlines. Agree staffing and emergency procedures before enabling shared intake.

A background check every 30 seconds records overdue review/first-response escalation to another eligible Coordinator or administrator, once per target/deadline. If no backup qualifies, the case flags office attention. These are persistent in-app escalation records, not promises of delivered messages. The page refresh shows current reminders; the server must remain running for background work. Rescheduling an internal call does not reset a first-response clock or extend any official inspection/citation deadline. Closing sales follow-up never closes an inspection or violation.

## Actual, simulated and unavailable delivery

- **Demo:** email/text acknowledgments are labeled **Simulated**, never sent. Agency syncs remain unavailable/simulated. The acknowledgment is distinct from a human response.
- **Shared email:** an administrator must enable intake email acknowledgments and configure `CUSTOMER_RESEND_API_KEY` and `CUSTOMER_NOTIFICATION_FROM` with a verified provider sender. Configure shared HTTPS hosting, `CUSTOMER_PUBLIC_ORIGIN` and secure cookies per the README. Only an explicitly requested email receipt is queued. `Sent` means the provider accepted it, not confirmed inbox delivery. Existing opt-in deadline digest settings are separate.
- **Shared text/SMS:** no transport or provider integration exists. Consent and request can be recorded, but the status remains **Not configured**; no SMS is sent.
- No real email/text, agency action, social publication or advertising spend occurs in development tests. Tests inject fake transports.

## Persistence, recovery and attribution

`intake.mjs` stores public submissions and acknowledgment jobs in SQLite, alongside existing audited prospect records. A submission key prevents duplicate receipts across restart; reuse with changed contents is rejected. Delivery claims are persisted before provider calls with idempotency keys. Restarted processing jobs and ambiguous transport failures become **Uncertain** and are not blindly retried. Known provider errors become **Failed**. Inspect provider logs and reconcile before any operational recovery; there is no automatic retry or operator retry UI for failed/uncertain receipts. Back up the entire private data directory using the README procedure.

Public routes accept only the configured opaque form token and bounded fields, enforce origin checks, rate limiting and a honeypot, and never expose the private prospect list. The token is a public form address, not user authentication. Review abuse controls, TLS, monitoring, retention and consent before public deployment. Demo identity switching is not production authentication. No deployment is performed by this feature.

Authenticated staff views, CSV exports and audit access enforce existing organization/property scopes on the server. Customer accounts cannot view the prospect pipeline. Referral person/business is stored separately from platform tags. A new tagged campaign creates only a labeled **unverified link-tag reference**, not a synchronized marketing plan. URL tags can be altered; they do not prove a platform click, verified referral or conversion. Never put personal information in tracking tags.

For external prospects, use an intentionally configured HTTPS host; `localhost` and `127.0.0.1` work only on the server computer. A cloud development instance needs an authorized preview route. Do not promise that a local URL is accessible on another device.

## Validation

`npm test` includes intake API tests for validation, scopes, assignment, idempotency/restart, staff review, contact outcomes, history, safe CSV, overdue escalation and fake-provider delivery/uncertainty. `npm run test:intake-browser` exercises the full cross-app link → mobile intake → simulated receipt → staff review → unsuccessful contact/reschedule → CSV download flow. Tests use isolated temporary databases and local ephemeral ports.
