# Prospect relationships and inspection close-out

All screenshots use fictional demonstration data. Contact details, campaign plans, stage counts and inspection results are examples, not actual CSTC customers or results.

## Internal prospect workspace

![Prospect workspace and one-click demo views](relationships/prospect-workspace-desktop.png)

The staff prospect list keeps contacts, target customer type, sales stage, owner, dated next step and campaign context in one database-backed workspace. Pipeline cards filter stages; search includes contacts and linked campaign names. Customers cannot access this internal list or its private sales history. An overdue follow-up is an internal sales target, separate from inspection severity or an official safety deadline.

Campaign references link marketing context to prospects and then to inspections. References are maintained manually; no Social Studio or advertising-platform synchronization is implied. A campaign association alone does not establish attribution or a sale.

## Inspection close-out

![Guided inspection close-out](relationships/guided-inspection-closeout-desktop.png)

The inspection checklist connects creation, findings, customer correction evidence, independent review and final close-out. A final report must be reviewed and every finding closed before a qualified inspector can close out the inspection. Official citations retain their required documentary authority acceptance and re-inspection checks. Reopening a finding invalidates its parent inspection close-out while preserving history.

The **Inspector view** and **Customer view** buttons at the top switch simulated identities in one click, keeping the current record when both identities may access it. Shared authenticated mode does not expose these buttons.

## Mobile customer view

![Mobile customer view and demo disclosure](relationships/guided-inspection-customer-mobile.png)

Both demo view buttons remain visible on mobile. The note explicitly states that email/text notifications and agency syncs are simulated: no messages are sent and no agency records are updated. Actual record persistence and in-app reminders remain functional. Customers see their permitted inspection and correction records, not the internal prospect contacts.

These images are captured by `test/relationship-browser.mjs`, which exercises the complete prospect → inspection → finding → proof → independent verification → close-out path with temporary local data.
