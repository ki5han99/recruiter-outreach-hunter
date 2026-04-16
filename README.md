# Hunter-Based Recruiter Outreach Automation

This Apps Script project replaces the old inbox-reply workflow with an outbound sourcing flow powered by Hunter.

It finds recruiter, talent, and data-platform decision-maker contacts for the company domains you explicitly provide, filters them, checks deliverability status, and creates Gmail drafts with your resume attached. When the seniority-filtered Hunter search is too sparse, it tops up with a general contact search for the same domain so the automation can keep finding legitimate contacts.

## What Changed

- The old workflow replied to inbound emails and could misclassify job boards such as Lensa.
- The new workflow does not scan your inbox for recruiter messages.
- It only works from company domains that you list in `TARGET_DOMAINS`.
- It defaults to `DELIVERY_MODE=draft` so you can review every contact before anything is sent.

## Files

- `Code.gs`: Apps Script logic for Hunter lookup, filtering, verification, and Gmail drafts.
- `appsscript.json`: Apps Script manifest and OAuth scopes.
- `SCRIPT_PROPERTIES.template.txt`: Script properties template.

## Setup

1. In Apps Script, replace your current `Code.gs` with [Code.gs](/Users/sainandakishanedimadakala/Sites/recruiter-outreach-hunter/Code.gs).
2. Replace the manifest with [appsscript.json](/Users/sainandakishanedimadakala/Sites/recruiter-outreach-hunter/appsscript.json).
3. Update Script Properties using [SCRIPT_PROPERTIES.template.txt](/Users/sainandakishanedimadakala/Sites/recruiter-outreach-hunter/SCRIPT_PROPERTIES.template.txt).
4. Set `RESUME_FILE_ID` to the Google Drive file ID for your resume.
5. Set `HUNTER_API_KEY` to your Hunter API key.
6. Replace `TARGET_DOMAINS` with the company domains you actually want to target.
7. Run `setupRecruiterOutreach()`.
8. Run `previewRecruiterContacts()`.
9. Review the preview results in the Apps Script logs.
10. Run `runRecruiterOutreach()` only after the preview looks good.
11. When you are ready for automatic weekday sending, set `DELIVERY_MODE=send` and run `installWeekdayMorningTrigger()`.


## Local Workflow

This folder is connected to Apps Script through `clasp` and versioned with Git.

To push the latest local script files:

```bash
cd "/Users/sainandakishanedimadakala/Sites/recruiter-outreach-hunter"
./scripts/deploy.sh
```

To commit and push in one step:

```bash
cd "/Users/sainandakishanedimadakala/Sites/recruiter-outreach-hunter"
./scripts/deploy.sh "Tighten recruiter title filtering"
```

The deploy script:

- shows Git status,
- creates a commit if you pass a message,
- pushes `Code.gs` and `appsscript.json` to Apps Script using the `owner` clasp account.

## Recommended Settings

- Keep `DELIVERY_MODE=draft` until you have reviewed several runs.
- Keep `ALLOWED_VERIFICATION_STATUSES=valid` initially.
- Only add `accept_all` later if you are comfortable with a higher bounce risk.
- Start with a short domain list rather than a huge batch.
- The weekday scheduler sends at 9:00 AM `America/New_York` time on Monday through Friday.
- Scheduled runs select up to 15 contacts per day by default, auto-send up to 10, and draft the overflow so the batch stays conservative.
- `MAX_SENDS_PER_RUN` controls the automatic send cap, and `SCHEDULED_MAX_CONTACTS_PER_RUN` controls how many total contacts the weekday run can prepare.
- Each run spreads outreach across companies using `MAX_CONTACTS_PER_COMPANY_PER_RUN` so you do not hit one company too hard in a single batch.

## Main Properties

- `HUNTER_API_KEY`: Your Hunter API key.
- `TARGET_DOMAINS`: Comma-separated or newline-separated list of company domains.
- `HUNTER_DEPARTMENTS`: Default `hr`. The script also runs an unscoped fallback search so engineering-side decision makers can still be discovered.
- `HUNTER_EMAIL_TYPE`: Default `personal`.
- `HUNTER_SENIORITIES`: Default `senior,executive`.
- `MIN_CONFIDENCE`: Minimum Hunter confidence score before outreach.
- `RECRUITER_POSITION_KEYWORDS`: Recruiter and talent-acquisition title keywords.
- `DECISION_MAKER_POSITION_KEYWORDS`: Explicit hiring-manager and data-leadership titles to include.
- `DECISION_MAKER_ROLE_KEYWORDS`: Leadership role words like manager, head, and director.
- `DECISION_MAKER_FUNCTION_KEYWORDS`: Data-platform function words that must pair with the leadership role words.
- `MAX_CONTACTS_PER_COMPANY_PER_RUN`: Limits how many target contacts from one company can be emailed in a single run.
- `MAX_SENDS_PER_RUN`: Conservative auto-send cap for any run using `DELIVERY_MODE=send`.
- `SCHEDULED_MAX_CONTACTS_PER_RUN`: Total contacts the weekday schedule can process before it drafts the overflow.
- `ALLOWED_VERIFICATION_STATUSES`: Usually `valid`.
- `MIN_ACCEPT_ALL_SCORE`: Used only if you allow `accept_all`.

## Important Behavior

- The script stores processed emails in Script Properties to avoid duplicate outreach.
- `clearOutreachState()` resets that memory if you intentionally want to rerun a domain list.
- `installDailyTrigger()` is safer than hourly runs because Hunter credits are limited.
- `installHourlyTrigger()` still exists, but daily is the better default.
- `installWeekdayMorningTrigger()` installs Monday-Friday morning triggers for automatic sending.
- `previewHunterAccountUsage()` shows your Hunter plan name, searches remaining, reset date, and the estimated searches needed for the current domain list.
- Scheduled runs only send when `DELIVERY_MODE=send`; otherwise they log and exit without emailing anyone.
- When `DELIVERY_MODE=send`, the script sends only the first `MAX_SENDS_PER_RUN` contacts and places the remaining selected contacts into Gmail drafts.
- Automatic sends are paced with a short delay between emails to avoid bursty delivery.
- Auto-send batches are also capped by the script's remaining daily mail quota before any emails are sent.
- Scheduled runs use the same recruiter and decision-maker filters as previews, but they spread sends across companies and respect the send cap before sending.
- Within each company, the selector prefers one decision maker and one recruiter before taking a second contact from the same lane.

## Safer Workflow

1. Add 5 to 10 target domains.
2. Run `previewRecruiterContacts()`.
3. Confirm the names, titles, and companies look legitimate.
4. Run `runRecruiterOutreach()` in draft mode.
5. Review the drafts in Gmail.
6. Set `DELIVERY_MODE=send` only after the drafts look right.
7. Install `installWeekdayMorningTrigger()` when you are ready for automatic weekday sending.

## Notes

- Hunter Domain Search returns emails found for a domain, including metadata like contact name, role, type, confidence, and verification status.
- Hunter Email Verifier returns a validity status and score for individual emails.
- Apps Script uses `UrlFetchApp` for outbound API calls and `GmailApp.createDraft()` for draft creation.
