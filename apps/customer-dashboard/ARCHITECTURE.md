# Inspection system architecture

The new entry point is `server.mjs` and `public/`. Node.js 24 supplies HTTP, cryptography and SQLite; the pinned `web-push` runtime package signs/encrypts optional browser notifications; there are no remote browser scripts. The original customer experience (`prototype.fragment.html` → generated `index.html`) is preserved at `/prototype/`. Social Studio remains independent.

## Data and request boundary

`model.mjs` defines validation, tenancy, deterministic summaries and reminder derivation. `server.mjs` owns authentication, server authorization, transactions, uploads and routes. `public/app.js` presents the workflow and sends JSON mutations; it never acts as the security boundary. `public/style.css` provides responsive layouts, keyboard focus and labels paired with status colors.

SQLite stores organizations, users, hashed sessions, business records, attachment metadata and an append-only application audit table. Each record has a kind, organization, property, creator/editor, timestamps and an integer version. JSON holds kind-specific data. Every business mutation uses an immediate transaction; version checks return HTTP 409 rather than silently overwrite another teammate’s changes. The API is intentionally not a generic JSON record editor: each workflow action has a whitelist and state/role checks. Administrators with direct database access remain trusted operators; this is not a tamper-proof regulatory archive.

Files are stored outside the browser in a private server directory with random storage names, checksums and metadata. API access checks authentication, organization, property and release status. Customer downloads of staff reports require review, except explicitly reviewed finding-source material. Reviewed historical report versions remain available after new revisions. Correction uploads owned by another customer become available to permitted property members after evidence submission (staff can inspect property uploads). Draft notes remain private to their author. PDF, PNG, JPEG and WebP signatures and 10 MB limits are checked. Files are served as attachments; inline rendering is limited to images. **Malware scanning is not configured.**

## Core records

| Record | Purpose and links |
| --- | --- |
| Organization / site | Customer segment, property, contacts, jurisdiction, source/requirement scope |
| Inspection | Schedule with absolute instant + IANA time zone, coordinator, verified/unverified inspector identity, confirmation, preparation tasks/owners/deadlines, guide, report versions |
| Re-inspection | Inspection subtype linked to completed original inspection and specific findings at the same property |
| Guide | Property, applicable type, owner, source, instructions, approval/revision history in audit; edits reset approval |
| Finding | Immutable original description, severity/source classification, location, citation, original deadline, source document; mutable workflow separate |
| Draft / evidence | Private recoverable correction draft; immutable submission versions with notes, photos/files and independent review |
| Extension / acceptance / dispute | Documentary subrecords on finding; original deadline retained; disputes never suspend it; external acceptance labeled staff-recorded |
| Project / permit | Job scope, jurisdiction, applicability rationale, official source, application vs issued evidence, conditions and expiry |
| Task | Qualified corrective vs preventive action, root cause, owner, deadline, recurrence and previous-task link |
| Credential | Issuer, source, recorded expiry, owner and qualified source review; no credential validity guarantee |
| Message | Tenant/property conversation, optional inspection/finding/project link, actor/time on each reply |

## Permissions

Membership scopes every record and file. Empty property membership means all properties inside assigned organizations; explicit IDs restrict access further. Only administrators can have global organization access. Staff assigned to several organizations still need membership in each. Customer conversations are visible to permitted members of that property, not private one-to-one mail.

| Role | Actions |
| --- | --- |
| Customer | View permitted released records, confirm appointments, complete preparation, submit own assigned corrections, inquire, add credential dates pending review |
| Customer Manager | Customer actions plus property edits, correction assignment, preparation assignment, project planning and task completion within membership |
| Coordinator | Schedule visits, add property/guide/permit drafts, upload reports and reply; cannot verify findings or approve guides |
| Inspector | Staff actions; creating findings and technical approval additionally require the explicit qualified designation |
| Qualified Inspector | Review reports/guides/evidence, document extensions and authority acceptance, review permit/credential sources, record closure and prevention |
| Administrator | Provision organizations/users, scope memberships and qualification at creation, disable/re-enable and reset credentials; inspector approval still requires Inspector role and qualification |

A reviewer cannot approve their own submitted correction evidence. Closure requires internal evidence verification, an accepted reviewed linked re-inspection when required, and documentary authority acceptance when required. Official citations always require documentary authority acceptance. Neither a checklist, task completion nor photo upload closes a citation.

## Authentication and shared mode

Default demonstration mode has conspicuous simulated identity selection and fictional seed records. It is inappropriate for real customer information. Shared mode disables selection and requires individual username/password sign-in (salted scrypt), random HttpOnly SameSite=Strict session cookies, hashed server session tokens and eight-hour expiry. Disabling/resetting a user revokes sessions. No SSO, MFA, password recovery email or public self-registration is provided. Add a second administrator before changing administrator access; self-access changes are blocked. To change an existing member’s role/scope, provision a replacement account and disable the old one; in-place role editing is not implemented.

Use HTTPS and secure cookies in shared operation. JSON-only same-origin mutation checks, prepared statements, restricted static routes, a self-only script policy and escaped UI values reduce common web risks. Configure proxy trust, TLS, rate limits and operational monitoring for your host. Do not place credentials in URLs, source control or customer records.

## Reminders, schedules and metrics

Reminders derive from current inspection schedules, preparation deadlines, finding extensions, issued-permit expiry, credential renewals and open tasks. Cancellation/completion removes the relevant active target. Each person can save a 7/14/30/60/90-day advance window; later reminders remain visible and explicitly labeled. Browser refresh is every minute when no form/dialog is active. In-app delivery works while open. `notifications.mjs` adds per-user verified email opt-in, browser push subscriptions and a server-side daily scheduler with a durable delivery ledger. Shared HTTPS mode and provider/VAPID configuration are required; demo external delivery is disabled. SMS and agency submissions remain unavailable. See NOTIFICATIONS.md for scheduling, privacy, failure semantics and setup.

Schedules retain an absolute timestamp and explicit IANA zone. The form rejects nonexistent wall times and asks for first/second occurrence during a repeated daylight-saving hour. Dates without a time are evaluated in each record’s zone. A customer confirmation records acknowledgment, not a passing outcome.

Metrics use actual scoped database records, including clearly labeled samples in demo mode. Finding workload: pending = Open/Assigned, active = other non-closed states, complete = Closed. Timing medians omit missing/invalid pairs and show “Not recorded” when absent; zero remains zero. Definitions and CSV export appear in the app. Date filters select records by creation date in America/Los_Angeles; upcoming windows use current time within that cohort. Similar-category flags are candidates for review, not verified repeat violations or a risk/compliance score.

## Remaining work and boundaries

This is a functioning, persistent manual inspection core suitable for controlled evaluation. It is not a claim that the entire design brief is production-complete. Remaining work includes customer notification channels/escalation/background delivery; formal source freshness policies and severity taxonomy; richer configurable inspection checklists; external agency/permit-system integration; a validated rules library; advanced archive/date/type facets; enterprise identity and account recovery; offline capture/synchronization; antivirus scanning, retention and managed object storage at scale; independent security/accessibility review; and real verified company branding/service/source material. No public deployment, regulatory filing, real notification or payment occurs in development.

Invoices, unauthenticated prospect intake, service-request lifecycle and other original business tools remain the explicitly labeled browser-memory prototype. They are preserved, not represented as shared backend modules. New Messages is real authenticated property-scoped portal storage, with no external delivery or unauthenticated prospect intake.

## Relationship workspace and guided close-out

`relationships.mjs` validates internal prospect and manual campaign-reference mutations using the existing transactional record store. `public/relationship-ui.js` provides the contact list, pipeline, campaign references and inspection handoff; `public/inspection-workflow.js` provides guided next steps and explicit close-out checklists. The shared browser renderer passes these modules UI/state helpers; authorization never depends on the renderer.

New record kinds are `prospect` and `marketing-campaign`. Prospect contacts, owner, next-step date, sales stage, linked campaign IDs, manual contact activities and stage history persist in SQLite and survive process restarts. Contacts are validated for formatting, not independently verified. Record versions protect edits. Scope stays fixed on edit so contact information cannot silently move between organizations/properties. Staff with explicit property restrictions cannot read organization-wide CRM records. Customers cannot read either record kind or its CRM audit entries, even within their organization.

Campaign references use manually maintained scope and safe HTTP(S) links. There is no cross-application database access, automatic import, messaging or platform API operation. Marketing attribution remains manual. Demonstration-only fictional prospects/campaigns are added once with a versioned seed marker, including on existing demo databases; real shared-mode databases are never seeded with prospect samples. Restarts do not reset edits or restore archived prospects.

Inspections optionally store `prospectId`; server validation requires the same organization and a compatible permitted property. Customers may view the inspection but cannot dereference the internal sales relationship. Qualified final close-out records `closedOutAt`, `closedOutBy`, `closeoutNote` and retained close-out history. A reviewed report and closed findings are required; reopening a finding clears its parent’s close-out transactionally. Existing independent review and official-citation acceptance checks remain intact.

The top role-switch buttons use the existing demo session endpoint only when the server declares demo mode; shared mode continues to require individual credentials. The on-screen email/text/agency note describes simulated external delivery, while real local record persistence and in-app reminders remain functioning features.

## App help and meetings

`help-meetings.mjs` owns private app-help chats and meeting requests. It stores `help-meeting` records and linked `message` records in the existing transactional database. Direct help chats use `supportChat`; meeting conversations use `supportMeetingId`. `mayReadHelp` is enforced by record lookup, state filtering and audit filtering in addition to organization/property permissions, keeping these records private to the requester and permitted staff. Only Coordinator/Administrator office staff can confirm, assign or complete appointments; client time changes and cancellations are limited to their own requests. Confirmation validates the active worker's scope and rejects overlapping reservations across all app records. Optimistic versions protect concurrent changes. Reschedule requests keep their prior reservation until confirmation/cancellation.

Per-user, per-message read positions live in metadata and only advance to a message count that already exists. Unread counts include subsequent messages by other actors. Generic property messages use the same unread/read mechanism while retaining their previous visibility. `public/help-ui.js` adds the help tab and staff controls; the existing message thread displays both human replies and meeting status updates. Polling pauses while typing and manual refresh preserves reply text. No external calendar, video/calling platform, live-chat staffing service, email/SMS dispatch or automatic support-response bot is introduced.

## Public prospect intake and coordinator case work

`intake.mjs` adds explicit administrator-controlled intake configuration, validated unauthenticated submissions at a token-addressed form, durable acknowledgment jobs, assignment and human review targets. `prospect-tools.mjs` implements scoped/filterable CSV exports and shared outcome definitions. `public/inquire.*` supplies the public form; `public/prospect-followup-ui.js` supplies private case controls. Existing prospect JSON records retain activity, attribution, priority reviews and follow-up/escalation history with optimistic versions and transactional audit entries. The deadline screen opens related cases; no official deadline or inspection closure gate is bypassed.

Two new SQLite tables persist submission idempotency and acknowledgment delivery state. Email uses the existing server-side notification adapter only when configured and explicitly enabled. Demo sends nothing; SMS has no adapter. Uncertain email outcomes require reconciliation, not automatic retry. See [INTAKE.md](INTAKE.md) for setup, elapsed-hour policy, recovery and exact limitations. Social Studio inserts a tagged URL on author request; it does not synchronize private CRM data or campaign plans.
