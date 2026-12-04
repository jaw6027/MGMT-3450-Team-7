# CSTC Customer Dashboard

A persistent manual inspection, compliance and prospect relationship workspace runs at the app root. The existing business dashboard prototype remains available at `/prototype/`; its message/invoice/calendar demonstrations are preserved.

## Start locally

Requires **Node.js 24+** (built-in SQLite). Install the pinned web-push dependency with `npm ci` in this directory before starting.

```bash
cd apps/customer-dashboard
npm start
```

Open **http://localhost:3001 on the same computer running the server**, then select a clearly labeled demonstration identity. Default sample records are fictional; changes persist in ignored `data/customer.sqlite` and `data/files/`. Choose Jordan to try the customer workflow, Sam for qualified inspection review, Casey for coordination, and Alex for administration. Taylor demonstrates a separate customer organization. Identity switching is simulated, not production authentication.

To start this app and Social Studio together, run `node scripts/preview-apps.mjs` from the repository root. Both bind to your computer. A server running in Codex Cloud requires a configured forwarding/HTTP preview before its local address can work on a Mac or iPad. Nothing here deploys publicly.

## Working inspection features

- Organization/property overview with reviewed critical findings first, overdue dates, missing records, upcoming visits and pending verification. Status is evidence-scoped, never a guarantee of legal compliance.
- Persistent property profiles, customer segments and server-enforced organization/property membership.
- Inspection and re-inspection calendar/list, search, status/type/coordinator/date filters, explicit time zones, daylight-saving ambiguity checks, customer confirmation and preparation owners/milestones.
- Source-backed preparation guides with qualified approval and automatic approval invalidation on edits.
- Immutable original findings/citations, separate severity and lateness, source documents, inspector notes/photos, assigned corrections and original/extended deadlines.
- Recoverable server-side correction drafts, real file uploads/downloads, multiple evidence submissions, requests for more evidence and independent verification. Reviewers cannot verify their own correction submissions.
- Linked re-inspections, documentary external acceptance, gated closure, reopen reasons and disputes that never suspend deadlines automatically.
- Searchable report archive with reviewed and pending versions retained; customers cannot download unreviewed staff reports. Historical approved versions remain available.
- Project/permit applicability review, application vs issued status, documentary permits, conditions and expiry reminders. No application status authorizes work.
- Reviewed corrective/preventive tasks, root-cause notes, assigned due dates and monthly/quarterly/annual follow-ups. Completing a recurring task creates one successor; duplicate completion is blocked.
- Credential renewal source review, portal messages tied to properties and optionally inspections/findings/projects, actual in-app deadline reminders with a persistent personal advance window.
- Workload chart, timing metrics, creation-date/property filters, missing values distinct from zero, definitions and CSV export.
- Shared-mode individual password sign-in, session revocation, administrator provisioning, scoped server permissions, optimistic conflict protection and transactional audit history.
- Mobile navigation, accessible form labels, keyboard focus/dialog handling, text status labels, safe file handling and clear save/error feedback.

The app does **not** automatically verify legal requirements, current URLs, authority decisions, permits, credentials or CSTC business claims. Use reviewed real sources and qualified personnel. Branding is provisional. No real client records are seeded.

## Try the complete manual workflow

1. Open the demonstration as Jordan; select Sample facility A. Review the illustrative critical finding and its next action.
2. Open Inspections & visits. Review scope and guide, complete preparation tasks and confirm the appointment.
3. Switch to Casey or Sam to attach the completed inspection report. Sam reviews it. Jordan can then download the released report.
4. Sam records source-backed findings. Official citations require the citation reference, authority, jurisdiction, original document, source confirmation and agency/regulatory deadline.
5. Jordan starts the assigned correction, opens **Submit proof of correction**, adds notes/photos and saves a draft. Reload and reopen to recover it; submit for review.
6. Sam requests more evidence. Jordan submits a new version. Sam independently approves the correction.
7. If required, Casey schedules a linked re-inspection after the original inspection is complete; Sam reviews its report and records the accepted outcome. Sam records required authority acceptance from documentary evidence. No agency API is implied.
8. Sam selects **Verify closure requirements**. The server blocks closure until all required checks pass. Add reviewed preventive follow-up and track future obligations.
9. Use Messages for a property inquiry; review reminders and metrics. Switch to Taylor to confirm the other customer cannot see these records.

## Shared authenticated mode

Use a **separate empty data directory**; demo/shared modes cannot share a database. Set the following environment variables in your server’s secure configuration (do not commit secrets):

| Variable | Meaning |
| --- | --- |
| `CUSTOMER_DEMO_MODE=false` | Disables simulated identities and illustrative seeding |
| `CUSTOMER_DATA_DIR` | Absolute private directory for database and media |
| `CUSTOMER_ADMIN_PASSWORD` | At least 14 characters; initializes username `admin` on first shared startup |
| `CUSTOMER_COOKIE_SECURE=true` | Required when serving through HTTPS; leave false only for local HTTP testing |
| `CUSTOMER_PUBLIC_ORIGIN` | Exact HTTPS origin when behind a reverse proxy; e.g. your private configured host |
| `CUSTOMER_HOST` / `CUSTOMER_PORT` | Bind address/port; defaults `0.0.0.0:3001` for direct startup |

Start `node server.mjs` after setting these values. Sign in as `admin`, create organizations/properties and provision individual members. Only Inspector-role members with an explicit qualified designation can approve technical records. Administrators are not automatically qualified inspectors in shared mode. Create a second administrator for access recovery. Roles/scopes are selected on account creation; replacing and disabling an account is currently required to change them. There is no self-service password recovery, SSO or MFA.

Before real customer use, configure TLS, private access, file scanning, host monitoring, backup/retention and verified source material; conduct an independent security/accessibility review. Do not expose demo mode to real customer information.

## What remains external or prototype-only

Opt-in email and phone push reminder delivery is implemented with a persistent daily delivery ledger and a background scheduler. **Live delivery requires shared HTTPS mode, an email provider and/or VAPID keys.** Demo mode never sends externally. See [notification setup and behavior](NOTIFICATIONS.md). SMS/text delivery is not implemented. In-app reminders still recalculate while the page is open. There is no agency filing, automatic permit validation, external rules library or automatic legal compliance assessment. Offline saves/synchronization are not implemented; save a server draft while connected. Malware scanning and managed cloud object storage are not configured.

Original invoices, service-request metrics, customer feedback and other general business modules remain a labeled **browser-memory prototype** at `/prototype/`. Those changes do not persist to the shared inspection database. The inspection Message Center stores authenticated property conversations. Public prospect intake is now a separate persistent workflow at `/inquire`, configured by an administrator. See [architecture and remaining work](ARCHITECTURE.md) for precise boundaries and the [design brief](INSPECTION-COMPLIANCE-PROMPT.md) for the broader target.

## Tests

```bash
npm run check
npm test
npm run test:inspection-browser
```

The browser test requires Playwright and Chromium already installed; set `PLAYWRIGHT_MODULE` to the Playwright module path and `CHROMIUM_PATH` if needed. `npm run test:browser` validates the preserved original prototype. The new browser test covers role switching, appointment preparation/confirmation, correction drafts/files, revisions, independent approval/closure, time-zone/DST validation, report release, calendar, messages, export and mobile layout. API tests cover tenant/property isolation, immutable sources, file release, self-review, stale versions, credential/permit boundaries, session revocation, recurring task duplication and full server-restart recovery. Tests use temporary directories and ephemeral local ports; no notifications, regulatory filings, social posts or payments are sent.

From the repository root also run `node --test scripts/preview-apps.test.mjs` for the dual launcher. Node’s built-in SQLite may display an experimental warning on some Node 24 versions.

## Backup and recovery

Stop the app cleanly, then back up the **entire private data directory**, including database and files, to encrypted access-controlled storage. Never copy just the SQLite file while it is running in WAL mode. Restore the full directory to a compatible Node 24+ host with the same demo/shared mode and private permissions, then sign in and verify a report download and saved record. Keep secrets separate from backups; rotate passwords/revoke sessions after an incident. No schema version migration is needed for existing customer prototypes because they had no shared database; new SQLite tables initialize on startup.

To reset demonstration data, stop the app and move its demo data directory aside; restart to seed a fresh demonstration. Never do this with shared customer data. Preserve backups and use your organization’s retention requirements.

## Files and screen guide

- [Architecture / data model / permissions / limitations](ARCHITECTURE.md)
- [Screen annotations and screenshots](docs/INSPECTION-SCREENS.md)
- `server.mjs` — backend and security boundary; `model.mjs` — validation and summaries.
- `public/` — new responsive inspection interface.
- `prototype.fragment.html` — original prototype source; `index.html` — generated original export; `python3 scripts/build.py --check` verifies they match. Do not replace the export manually.

## Prospect relationships and guided close-out

The internal staff workspace includes **Prospects & relationships** and **Marketing campaigns**, backed by the shared database. See the [relationship and workflow screen guide](docs/RELATIONSHIP-SCREENS.md) for demonstration screenshots.

- Persistent prospects include commercial, municipal, business-partner and other segments; multiple named contacts with business email/phone and role; staff owner; sales stage; dated next step; source; campaign links; stage/contact-activity history; and reversible archiving. Active prospects require a next action and follow-up date; Lost requires outcome notes.
- Sales stages are **New → Contacted → Qualified → Proposal sent → Won / Lost**. They are manually recorded, editable stages rather than claims of verified revenue. Follow-ups appear in staff in-app reminders and can contribute to opted-in email/push digests for their assigned staff owner. Contacts, campaigns and their audit entries stay hidden from customer accounts; organization and property restrictions apply on the server.
- Campaign references have a name, objective, target audience, channels, owner, dates, optional external link/ID and related prospects. These are real persisted manual records in this dashboard. They are **not synchronized with Social Studio or advertising platforms**. A link supplies attribution context, not proof of a conversion. No campaign is published or launched.
- A prospect’s **Create inspection** action carries its relationship ID into a permitted property’s inspection. The prospect then links back to that inspection. It never changes the sales stage automatically.
- **Inspection workflow** adds a next-action checklist: create inspection → log violation/finding → customer uploads proof → qualified independent review → close finding → review final report → close out inspection. Existing requirements for official citations, re-inspections and documentary acceptance remain enforced.
- Final inspection close-out requires a reviewed report and every finding closed. The server blocks premature close-out and unauthorized closure. Reopening a closed finding invalidates its parent inspection close-out and preserves history. Do not interpret an internal close-out as agency approval or a legal compliance guarantee.
- Demo-only buttons **Inspector view** and **Customer view** sit at the top of every authenticated screen. They switch to Sam and Jordan in one click, preserve the current accessible inspection/finding, and fall back to Overview when the new identity lacks access. These are explicitly simulated identities; shared authenticated mode has no role-switching buttons.
- A small on-screen note says: **“Demo note: Email/text notifications and agency syncs are simulated. No messages are sent and no agency records are updated.”** The working in-app records and reminders are separate from external services, which are disabled in demo mode. Shared-mode users can configure opt-in email and push reminders under Notification preferences; see NOTIFICATIONS.md.

Try: choose Inspector view → add a campaign reference → add a prospect with contacts and next step → create its inspection → log an internal finding → Customer view → upload correction proof → Inspector view → review evidence and close the finding → attach/review final report → confirm inspection close-out. Official citations still need actual documentary authority acceptance and any required re-inspection.

Validation: `npm test` includes the prospect persistence/access/validation and inspection close-out API checks. `npm run test:relationship-browser` exercises the complete UI workflow, one-click views and mobile layout. Set `RELATIONSHIP_SCREENSHOT_DIR` to capture optional screenshots outside the repository. `INSPECTION_SCREENSHOT_DIR` redirects the existing inspection browser test’s screenshots during regression checks.

### Lead and follow-up summary

Staff see summary counts on Overview and Prospects & relationships: total leads, open leads, follow-ups due today, upcoming follow-ups in the next seven days, overdue follow-ups, qualified leads and conversions (manually marked Won). Counts follow the current organization/property scope and exclude archived prospects. Total leads includes open, Won and Lost records. Upcoming means tomorrow through day seven in each prospect’s time zone; Won/Lost records do not contribute follow-ups. Table search and stage filters do not change the scope totals. Conversions are recorded sales outcomes, not verified revenue or automatically provisioned customer accounts. Browser validation: `npm run test:relationship-counts-browser` with the same Playwright environment variables as other browser suites.

### App help, private help chat and office meetings

Open **App help & meetings** in the sidebar. This section is for anyone who wants a person to help them navigate the dashboard, including clients moving from paper records. **Start help chat** saves a private question for the office without needing an appointment; reopen the conversation from this tab or Messages. Replies may take time: this is saved office messaging, not a staffed instant chat or an AI assistant.

For a walkthrough, choose **Request a help meeting**, select the property, topic, preferred date/time, time zone, duration (15/30/45/60 minutes) and phone/video/in-person method. Office staff with Coordinator or Administrator roles review requests, choose an eligible office worker, confirm the actual time and provide joining instructions. Client requests do not represent availability or confirmed appointments. No external calendar, calling or video service is connected. Overlapping confirmed help meetings for the same office worker are rejected within this app; staff must still check their real office calendars.

Clients can request a different time or cancel. A rescheduling request keeps any last confirmed appointment reserved until the office changes or cancels it. Staff can record completion after the confirmed start time. Confirmation, time-change, cancellation and completion updates are saved to the linked Messages conversation. Requesters and permitted staff can read and reply; other clients cannot read the help request, chat, conversation or their audit history, even within the same property. General property inquiries retain their existing sharing rules.

Messages shows new-update counts, and opening a conversation marks its displayed messages read for that account. Replies and read positions persist after restart. Updates refresh approximately every minute when no form is active and you are not typing; **Check for updates** refreshes immediately while preserving an unsent reply. New replies arriving after a read position remain unread. Message text and meeting updates are stored in the portal; this feature does not email or text users and is separate from opted-in deadline digests. Demo requests and replies are local sample records; they do not contact real office staff. Do not share passwords or use this feature for emergencies.

Test with `npm test` and, with the documented Playwright environment variables, `npm run test:help-meeting-browser`. Tests use isolated data and cover office/client conversations, unread/read markers, privacy within and across organizations, scope revocation, restart persistence, scheduling conflicts, state transitions, draft preservation and mobile layout. To try both sides in demo mode, use Jordan for the client and Casey for the Coordinator office-worker view.

## Form explanations and examples

Question-mark buttons beside fields explain what to enter and show an example. Hover, focus or tap a question mark; Escape or an outside tap closes the help. Empty text fields show example placeholders without changing their values. Inspection, correction evidence, prospect/customer intake, notifications, help-chat and meeting forms use the same help system, including dynamically added contacts. Original standalone prototype forms include a self-contained copy.

See [shared field-help implementation and validation](../../shared/field-help/README.md). Tooltips do not change validation, permissions, review requirements, entered data or notification settings. `npm run test:field-help` validates both apps’ help behavior.

## Campaign inquiries and coordinator follow-up

The shared database now stores public prospect inquiries, referral sources, tagged campaign references, coordinator assignment, staff urgency decisions and contact outcomes. See [intake setup and limits](INTAKE.md) before enabling a public form. In demo mode, email/text acknowledgments are **simulated**; agency sync remains simulated/unavailable. No AI assigns priority.

From **Prospects & relationships**, open a prospect or use **Open case** on a related deadline. Record contact attempts, complete an internal follow-up, or move its date with an explanation; previous dates and notes remain in history. These actions never extend an official inspection/citation deadline. Use **Download follow-up CSV** for scoped business contacts, optionally unsuccessful attempts and explicitly included closed prospects. Do-not-contact records are excluded.

Run `npm run test:intake-browser` for the cross-app campaign link → mobile inquiry → simulated acknowledgment → coordinator review → contact outcome → CSV download workflow. API tests include restart persistence, permissions, duplicate receipts, overdue escalation and an injected fake email provider. No test sends a real message.
