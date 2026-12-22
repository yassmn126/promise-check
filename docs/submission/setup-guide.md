# Promise Check: setup guide for judges

Promise Check finds the promises your company makes on customer calls, then
checks each one against live Jira work. It runs in Confluence and Jira, and uses
a Rovo agent to read the call notes.

Setup takes about 10 minutes.

## What you need

- An Atlassian Cloud site with **Confluence** and **Jira**, where you are a site admin.
- **Rovo turned on** for the site. The agent cannot open without it. Admins can
  check this in Atlassian Administration, under Rovo.
- One Jira project where you can create issues.

## 1. Install the app

1. Open the installation link:
   [Install Promise Check](https://developer.atlassian.com/console/install/6280e3cd-8c18-47fa-b42a-76680cb99afb?signature=AYABeFrj8yunFi24mMZMzuUi1sQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBbQzG9DF%2F3Ya3AX7mdMYLAQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNidTCPqmDly%2FKf8QQIBEIA7A8HYzGWNo91AIL%2B6yNKQDmEn39e%2FM2L0OBOLfvjBq3eAK0RErNtusGMy%2BtkGfcOEavQ8yK2M8zw%2BU%2FcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGHaswS6aFuT9yX9AL%2BbFxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMJAJ%2FBH9UhwCGPf6bAgEQgDue9VNCLKZz0pMVSaGyMy4LCyejgbcY8tufPNSrm%2B0lAN6yIYImWrKMLePvJ60g1ykAiuywHwoFx4ZYFgAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAaCjmsJo3lc7rjMQXiwwTL4AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyN5vgskpvQtGs8SrQCARCAO6GtNKRUo5MMuNGcSc720pbh0%2Bj1ANeb7w2e8XOIZ74vzscOI%2BXH%2F2xwYtCqblvLPmbCp96Mw9vc8E8UAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHb%2FPqUwY5IFZfdvR8gRH23%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ7Hmc8Uxae9tU%2FposAC2h8HVKbkjpYKb6O%2FpPPYFxjJnFjLL8djFOWShlYSpIMkpyFQuHgKSqe0JlFOF5RUBNVH3E%3D&product=confluence&product=jira)
2. Choose your site and approve the requested access. Promise Check asks for:
   - read Confluence pages (to read the call notes),
   - read and write Jira work (to find, link and create tickets),
   - app storage (to remember the promises and their links).
3. Accept the install for **Confluence** and **Jira**. Confluence is required.
   Jira is needed for the ticket panel and for creating tickets.

The app makes no calls outside Atlassian and uses no external AI service.

## 2. Add a Jira ticket to match against

In any Jira project, create one work item:

- **Summary:** `SSO login`
- **Due date:** 20 March 2027
- Leave it unassigned.

This lets you see a suggested match, a late status and a missing owner.

## 3. Create a call-notes page

Create a Confluence page with this title and text. Copy it as it is.

**Title:** Acme Corp: quarterly call, 15 Dec 2026

> Call date: 15 December 2026
> Attendees: Sam Rivera (account manager), Priya Shah (support lead), Dana Lee (Acme IT)
>
> Notes
> - Sam confirmed we will deliver SSO login for Acme by 1 March 2027.
> - Priya promised to provide an audit log export by the end of March.
> - We committed to host Acme's data in the EU before 1 April 2027.
> - Sam agreed to provide priority support for Acme's launch week.
> - We had offered Acme a custom dashboard, but Sam said that is no longer planned.
>
> Acme's action items (Dana)
> - Send us the list of admin users.
> - Book a training slot for the new admins.

Publish the page.

## 4. Find the promises

1. Under the page title, click **Promise Check** (it has a blue speech-bubble icon).
2. Click **Check promises**. Rovo opens with the Promise Check agent and a
   prompt that names the page.
3. Send the prompt. Rovo asks you to confirm before it saves anything. Confirm.
4. The agent should save **four promises**:
   - Deliver SSO login, 1 March 2027
   - Provide an audit log export, 31 March 2027
   - Host data in the EU, 31 March 2027 ("before 1 April")
   - Provide priority support, no date given

   It should leave out the withdrawn dashboard and Acme's own action items.
   Rovo is a language model, so the wording can vary from run to run.

## 5. Review them against Jira

1. Open **Promise Check** under the page title again.
2. Each row shows the promise, the exact quote from the page, the promised date,
   the Jira ticket and a live status.
3. On **Deliver SSO login**, the `SSO login` ticket appears as a possible match.
   Click **Link this ticket**. The status becomes **Late by 19 days** with a
   **No owner** flag, because Jira's due date is after the promised date.
4. On another promise, choose a project under **Create new tickets in**, then
   click **Create ticket**. The new ticket gets the promised date as its due date
   and links back to the notes.
5. Click **Remove link** to undo a link. Nothing is linked or created until you click.

## 6. See it from the Jira side

1. Open the `SSO login` ticket in Jira.
2. Open **Customer promises** in the ticket's apps area.
3. It shows who was promised what, by when, and the live status. The quote and a
   link to the notes appear only for people who can open the Confluence page.
4. Change the ticket's due date to 1 March 2027 or earlier, then reopen
   Promise Check on the page. The status changes to **On track**.

## Troubleshooting

- **"Rovo is turned off"**: turn on Rovo for the site, then try again.
- **No Promise Check under the page title**: reload the page. Check that the app
  is installed for Confluence on this site.
- **A quote was rejected**: the agent copied words that are not on the page.
  The app refuses those on purpose. Click **Check again** to rerun it.
- **No possible match**: matching needs the ticket summary to cover at least half
  of the promise's key words. You can still link by creating a ticket.
