# Hunter-Based Recruiter Outreach Automation

This Apps Script project replaces the old inbox-reply workflow with an outbound sourcing flow powered by Hunter.

It finds recruiter, talent, and data-platform decision-maker contacts for the company domains you explicitly provide, filters them, checks deliverability status, stores them in a lead queue, and sends or drafts Gmail outreach with your resume attached. The normal workflow is split in two: source leads from Hunter in the evening, then send from the stored queue the next morning.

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
8. Run `loadHunterLeads()` to fill the stored lead queue.
9. Run `previewLeadQueue()` and review the queued contacts that would be sent or drafted.
10. Run `runRecruiterOutreach()` only after the queue preview looks good.
11. When you are ready for automation, set `DELIVERY_MODE=send` and run `installRecruiterOutreachWorkflowTriggers()`.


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
- Evening lead-load runs source and store up to 50 fresh leads from Hunter by default.
- Morning send runs use the stored queue only; they do not query Hunter live.
- Evening Hunter lead loads skip companies still inside the cooldown window, so they do not spend searches on companies already queried or contacted the prior business day.
- Scheduled send runs select up to 15 queued contacts per day by default, auto-send up to 10, and draft the overflow so the batch stays conservative.
- `MAX_SENDS_PER_RUN` controls the automatic send cap, and `SCHEDULED_MAX_CONTACTS_PER_RUN` controls how many total queued contacts the morning run can prepare.
- Each send run defaults to one email per company per day using `MAX_EMAILS_PER_COMPANY_PER_DAY=1`, and `COMPANY_COOLDOWN_DAYS=1` prevents sending to the same company today or yesterday.

## Main Properties

- `HUNTER_API_KEY`: Your Hunter API key.
- `TARGET_DOMAINS`: Comma-separated or newline-separated list of company domains.
- `HUNTER_DEPARTMENTS`: Default `hr,it,management,executive`, so Hunter is queried for recruiter, IT/engineering, management, and executive contacts up front.
- `HUNTER_INCLUDE_UNSCOPED_SEARCH`: Default `false`. Set to `true` only if you want an extra broad Hunter search after the department-scoped searches.
- `HUNTER_REQUEST_LIMIT`: Maximum Hunter records requested in a single API call. Default `10` to avoid Apps Script UrlFetch bandwidth spikes on large domains.
- `HUNTER_REQUEST_DELAY_MS`: Delay between Hunter department searches for the same domain. Default `1000`.
- `HUNTER_EMAIL_TYPE`: Default `personal`.
- `HUNTER_SENIORITIES`: Default `senior,executive`.
- `MIN_CONFIDENCE`: Minimum Hunter confidence score before outreach.
- `MAX_DOMAINS_PER_LEAD_LOAD`: Maximum company domains queried by one evening lead-load run. Default `12`, so large target lists rotate over multiple days instead of overloading Apps Script.
- `SKIP_DOMAIN_ON_FETCH_ERROR`: Default `true`. If a single domain triggers an Apps Script fetch bandwidth error, the loader skips that company and continues instead of aborting the whole run.
- `RECRUITER_POSITION_KEYWORDS`: Recruiter and talent-acquisition title keywords.
- `DECISION_MAKER_POSITION_KEYWORDS`: Explicit hiring-manager and data-leadership titles to include.
- `DECISION_MAKER_ROLE_KEYWORDS`: Leadership role words like manager, head, and director.
- `DECISION_MAKER_FUNCTION_KEYWORDS`: Data-platform function words that must pair with the leadership role words.
- `MAX_CONTACTS_PER_COMPANY_PER_RUN`: Limits how many target contacts from one company can be selected in one run.
- `MAX_EMAILS_PER_COMPANY_PER_DAY`: Limits how many emails can be sent to one company per day. Default `1`.
- `COMPANY_COOLDOWN_DAYS`: Prevents selecting companies contacted within this many previous days, plus today. Default `1`, which blocks back-to-back-day outreach to the same company.
- `MAX_SENDS_PER_RUN`: Conservative auto-send cap for any run using `DELIVERY_MODE=send`.
- `SCHEDULED_MAX_CONTACTS_PER_RUN`: Total queued contacts the weekday morning send can process before it drafts the overflow.
- `MAX_LEADS_STORED_PER_LOAD`: Maximum fresh Hunter leads to add during each evening load.
- `MAX_LEADS_PER_COMPANY_PER_LOAD`: Maximum leads stored from one company in a single Hunter load.
- `MAX_LEAD_QUEUE_SIZE`: Maximum number of leads retained in the stored queue.
- `ALLOWED_VERIFICATION_STATUSES`: Usually `valid`.
- `MIN_ACCEPT_ALL_SCORE`: Used only if you allow `accept_all`.

## Important Behavior

- The script stores processed emails in Script Properties to avoid duplicate outreach.
- `clearOutreachState()` resets that memory if you intentionally want to rerun a domain list.
- `installDailyTrigger()` is safer than hourly runs because Hunter credits are limited.
- `installHourlyTrigger()` still exists, but daily is the better default.
- `installRecruiterOutreachWorkflowTriggers()` installs both workflows: Hunter lead loading at 6:00 PM New York time and queued sending at 9:00 AM New York time, Monday through Friday.
- `loadHunterLeads()` sources fresh Hunter contacts and stores them in the lead queue.
- `previewLeadQueue()` shows what the morning sender would send or draft from the stored queue.
- `previewHunterAccountUsage()` shows your Hunter plan name, searches remaining, reset date, and the estimated searches needed for the current domain list.
- Scheduled sends only send when `DELIVERY_MODE=send`; otherwise they log and exit without emailing anyone.
- When `DELIVERY_MODE=send`, the script sends only the first `MAX_SENDS_PER_RUN` queued contacts and places the remaining selected contacts into Gmail drafts.
- Automatic sends are paced with a short delay between emails to avoid bursty delivery.
- Auto-send batches are also capped by the script's remaining daily mail quota before any emails are sent.
- The sender skips any email already in `OUTREACH_STATE_JSON`, so the same recruiter is not sent twice.
- The lead loader skips companies already queried or sent today/yesterday by default, and the sender skips companies already sent today/yesterday, so the workflow avoids back-to-back company outreach.

## Safer Workflow

1. Add enough target domains to support the number of daily emails you want. With `MAX_EMAILS_PER_COMPANY_PER_DAY=1` and `COMPANY_COOLDOWN_DAYS=1`, 20 daily sends require a larger rotating company pool, usually 40+ companies, so the script can avoid contacting the same company on consecutive days.
2. Run `loadHunterLeads()` in the evening or manually when you want to refresh the queue.
3. Run `previewLeadQueue()` to confirm the queued names, titles, and companies look legitimate.
4. Run `runRecruiterOutreach()` in draft mode if you want to review one batch first.
5. Set `DELIVERY_MODE=send` only after the queued preview looks right.
6. Install `installRecruiterOutreachWorkflowTriggers()` when you are ready for automatic evening loading and morning sending.

## Notes

- Hunter Domain Search returns emails found for a domain, including metadata like contact name, role, type, confidence, and verification status.
- Hunter Email Verifier returns a validity status and score for individual emails.
- Apps Script uses `UrlFetchApp` for outbound API calls and `GmailApp.createDraft()` for draft creation.
