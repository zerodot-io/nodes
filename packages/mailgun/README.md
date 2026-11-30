# @zerodot/mailgun

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mailgun/mailgun.svg" alt="Mailgun logo" width="48" height="48">

Send emails with Mailgun, with text, HTML, attachments, tags, tracking, templates, and scheduled delivery, and start a workflow on a Mailgun event such as delivered, opened, clicked, or failed. Use it for transactional and bulk email.

## Install

In zerodot, go to **System > Nodes** and install **Mailgun**.

Manual: install `@zerodot/mailgun` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Mailgun (`mailgun.api`)

One operation: **Send Email**. The fields are:

- **From Email**, **To Email**, **CC Email**, **BCC Email**: separate many addresses with commas. A name is possible: `Nathan Doe <nate@example.com>`
- **Subject**, **Text**, **HTML**
- **Attachments**: the names of the binary properties that have the files, with commas between

Options:

- **Reply To**
- **Tags**: at most 3, with commas between
- **Delivery Time**: send the message later (`o:deliverytime`)
- **Tracking**, **Click Tracking**, **Open Tracking**: the default is the setting of the domain
- **Test Mode**: Mailgun accepts the message but does not deliver it
- **Require TLS**
- **Custom Headers** and **Custom Variables**: JSON objects. Mailgun adds `h:` and `v:` to the names
- **Template**, **Template Version**, **Template Variables**: use a stored template. Then Text and HTML are optional

The node sends a `multipart/form-data` request to `/v3/<Email Domain>/messages`. The output is the answer of Mailgun: `id` and `message`. When Mailgun gives an error, the node fails with the status, the message, and a short help text. A rate limit (HTTP 429) gives the time to wait from `Retry-After`.

### Mailgun Trigger (`trigger.mailgun`)

Starts a run on a Mailgun event:

- **Accepted**, **Delivered**, **Opened**, **Clicked**
- **Failed (Permanent)** and **Failed (Temporary)**: Mailgun sends both as `failed`, with a severity
- **Complained**, **Unsubscribed**, **Rejected**
- **All Events**

In the Mailgun dashboard, go to **Sending > Webhooks** and add the webhook address of the trigger for each event type. Each request must have a valid signature. The trigger computes the HMAC-SHA256 of the timestamp and the token with the **Webhook Signing Key**, and compares it in constant time. A request with a wrong signature, or a credential without the signing key, gets HTTP 401.

Optional **Replay Window (Seconds)**: the trigger refuses a request when the signed time is older than this.

The input has `type`, `event`, `severity`, `recipient`, `timestamp`, `messageId`, `subject`, `tags`, `reason`, `url`, `deliveryStatus`, `userVariables`, and `eventData` (the full event).

Mailgun sends events only to the address in the dashboard, so test listening is not available. Publish the workflow to get events.

## Credential

**Mailgun API** (`mailgun.apiKey`):

- `apiDomain`: `api.mailgun.net` (US) or `api.eu.mailgun.net` (EU)
- `emailDomain`: your sending domain, such as `mg.example.com`
- `apiKey`: secret. Mailgun uses it as the Basic auth password with the user `api`
- `webhookSigningKey`: secret and optional. Only the trigger needs it. Find it in the Mailgun dashboard, under **Sending > Webhooks**, as the HTTP webhook signing key

The **Test** button reads the information of the domain.

## License

AGPL-3.0-only
