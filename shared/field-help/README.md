# Field help from the self-test feedback

The walkthrough identified two problems: users could not tell what a form field meant, and they could not tell what a valid entry looked like. This enhancement adds a question-mark button beside each visible native input, select, checkbox and textarea in both apps, plus contextual placeholder examples for empty text fields. Dates, times, selects, file inputs and confirmations retain their native controls; their examples appear in the tooltip.

## Behavior

- Hover or focus a question mark to read a plain-language explanation and a clearly labeled example. Tap/click to keep it open; tap again or outside to dismiss. Escape dismisses help before closing an underlying form dialog. A pointer can move onto the explanation without it disappearing.
- Input names, selected values, existing values, required flags, validation patterns, file restrictions and server permissions are retained. Placeholder examples are never inserted into submitted values. Existing placeholders are preserved. No checkbox is checked automatically and no sample is presented as a real company fact or measured result.
- Buttons sit outside the actual labels, so help does not toggle checkboxes or change field labels. Each button has the accessible name “Explain this field” and a description containing the relevant field name, explanation and example. Controls retain their own accessible names and link to the same description. Buttons are keyboard focusable; touch targets grow on small/coarse-pointer displays.
- Help includes campaign objectives, success metrics, UTM identifiers, audiences, publication dates, contact intake, sales next steps, inspections, official-source references, severity, correction notes, uploads, permission confirmations, independent review and close-out. It also covers teammates’ new notification preferences, private help chat and meeting forms. Source requirements remain manually reviewed; samples never invent citations, credentials, contact details or compliance outcomes.
- New contacts, dynamically inserted forms and conditionally revealed fields are enhanced as they appear. Help is removed with its control; hidden fields do not leave visible icons or open tooltips behind. Floating descriptions stay inside the screen and outside clipped form containers.

## Files and integration

`field-guide.js` supplies wording keyed by label, field name, type, form context and available options. Extend its rules when adding a form; avoid generic explanations when a field needs a specific example. `field-help.js` enhances the existing DOM without changing the business form handlers. `field-help.css` supplies focus, layout, touch and print styles. `serve.mjs` exposes only three fixed, read-only static paths from both servers: `/field-help.js`, `/field-guide.js` and `/field-help.css`.

Both apps import the enhancer once and load the shared stylesheet. The original customer prototype remains self-contained: `apps/customer-dashboard/scripts/build.py` bundles these same sources into its marked help section and generated standalone export. Edit the shared files, then run that build command. Do not edit the generated help section by hand. The build check verifies both the fragment bundle and standalone export.

No new runtime dependency or external help service is added. Existing notification-provider dependencies from the shared repository remain unchanged. Tooltips send no data, notifications or requests to external sites.

## Validation

From the repository root, with Playwright and Chromium installed:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node shared/field-help/test/browser.mjs
```

Set `FIELD_HELP_SCREENSHOT_DIR` to capture optional local screenshots. Both app package files expose the same test as `npm run test:field-help`. The tests cover explanation/example content; empty values and native validation; preserved placeholders; hover/focus/touch behavior; Escape and outside dismissal; dynamic contacts and hidden controls; mobile viewport containment; campaign metrics/UTM guidance; prospect and inspection forms; correction evidence; and the standalone intake prototype. Temporary isolated demo data is removed afterward. Existing app workflows and API tests remain the regression checks for unchanged behavior.
