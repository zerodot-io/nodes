# @zerodot/mailcheap

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mailcheap/mailcheap.svg" alt="MailCheap logo" width="48" height="48">

Write, schedule, and send newsletters, manage contacts, segments, authors, automations, images, and sender domains, and read campaign reports with MailCheap. Use it to run a newsletter from a workflow.

## Install

In zerodot, go to **System > Nodes** and install **MailCheap**.

Manual: install `@zerodot/mailcheap` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### MailCheap (`mailcheap.api`)

- **Campaign**: create, get, get many, update, delete, duplicate, send test, schedule, unschedule, send, send to more contacts, pause, resume, get report, get recipients
- **Contact**: create, get, get many, update, update status, delete, add tags, remove tags
- **Segment**: create, get, get many, update, delete, count contacts
- **Author**: create, get many, update, delete
- **Newsletter**: get, get many
- **Automation**: get, get many, turn on, turn off, add contact, remove contact
- **Image**: upload (from binary data or from a URL), get many
- **Domain**: get many, add, check DNS, remove

A campaign has a subject, a body in Markdown, rich HTML, or full HTML, and **Additional Fields** for the preview text, the website option, the segment, the author, and the archive slug. To update a draft safely, set **Revision**. MailCheap fails the update when the draft is newer.

Send and Schedule start a real send, and you cannot recall the emails. Use **Send Test** first. In **Options**, **Check Tips** stops before the send and returns the tips of the content check.

A list can return all items (at most 5000) or a limit. Contacts, recipients, and images use cursor pages. Campaigns use one call (at most 200 items). Other lists have no pages.

When MailCheap gives an error, the node fails with the message, the reason, a short help text, and the error code. A rate limit (HTTP 429) gives the time to wait from `Retry-After`.

MailCheap sends newsletters to a list. The API has no call to send one email to one address and no attachments. To send a file, upload an image and use its URL in the content.

There is no trigger. The MailCheap API has no webhooks.

## Credential

**MailCheap API key** (`mailcheap.apiKey`): `apiKey`, from the **API keys** page of the MailCheap dashboard. MailCheap shows the key only once. Use a full access key. A signups only key can only add contacts. The **Test** button reads the newsletters.

## License

AGPL-3.0-only
