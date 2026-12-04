# @zerodot/drip

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/drip/drip.svg" alt="Drip logo" width="48" height="48">

Manage subscribers, tags, events, campaigns, and workflows in Drip. Create or update subscribers, get and list them, unsubscribe or delete them, apply and remove tags, record custom events, subscribe people to campaigns, and start or remove subscribers on workflows.

## Install

In zerodot, go to **System > Nodes** and install **Drip**.

Manual: install `@zerodot/drip` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Drip (`drip.api`)

- **Subscriber**: create or update, get, get many, unsubscribe from all, delete
- **Tag**: list, apply, remove
- **Event**: record
- **Campaign**: list, get, activate, pause, subscribe
- **Workflow**: list, get, activate, pause, start subscriber, remove subscriber

**Subscriber IDs and emails.** Get, unsubscribe from all, delete, and remove tag use **Subscriber ID or Email**. Remove subscriber from a workflow uses the same field. Create or update needs **Email** or **Subscriber ID**. An email must have the form `name@domain`.

**Create or update.** Sends one subscriber in each run. The fields are **New Email**, **Subscriber ID**, **Time Zone**, **UTC Offset** (whole minutes), **IP Address**, **Custom Fields**, **Tags**, **Remove Tags**, **Prospect**, **Base Lead Score** (whole number), **EU Consent** (`granted`, `denied`, or `unknown`), and **EU Consent Message**. Empty fields are not sent.

**Get many.** Filter by **Status** (`active`, `unsubscribed`, `all`, `prospect`, or `lead`) and by **Tag**. Without **Return All**, the node returns up to **Limit** items (1 to 5000, default 50). With **Return All**, it returns up to 5000 items. The node asks Drip for pages of up to 1000 items. It asks for the same page size on every page and keeps only the items that you asked for, so a **Limit** above 1000 that is not a multiple of 1000 returns the first **Limit** items in order.

**Lists.** **List** for tags, campaigns, and workflows follows the same rules as Get Many. It returns the items of the list.

**Tags.** **Apply** adds the **Tag** to the subscriber with **Email**. **Remove** removes the **Tag** from the subscriber with **Subscriber ID or Email**.

**Events.** **Record** sends an event for **Email**. **Action** is the event name, for example `Signed up`. **Occurred At** is an ISO 8601 date-time. **Properties** are custom values for the event.

**Campaigns.** **Get**, **Activate**, and **Pause** need **Campaign ID**. **Subscribe** adds **Email** to the campaign. It also takes **Double Opt-In**, **Starting Email Index** (a whole number, 0 or more), and **Reactivate Long-Term Inactive**.

**Workflows.** **Get**, **Activate**, and **Pause** need **Workflow ID**. **Start Subscriber** adds **Email** to the workflow. **Remove Subscriber** removes **Subscriber ID or Email** from the workflow.

**Delete.** **Delete** removes a subscriber from Drip. **Unsubscribe From All** unsubscribes the subscriber from all mailings and keeps the subscriber.

**Output.** List operations return an array of the items. Other operations return the answer of Drip. If Drip sends no body, the output is `{ "success": true }`.

**Limits and errors.** List operations send one request for each page. Other operations send one request. The node does not retry. Each request has a timeout. The default is 30 seconds, and the maximum is 300 seconds. Drip answers with HTTP 429 when it limits requests. The error then includes the `Retry-After` time when Drip sends one. Errors include the status and the messages from Drip. They never include the API token.

**Binary data.** The node does not use binary data.

**Triggers.** This package has no trigger.

## Credentials

### Drip API token (`drip.apiToken`)

- **API Token** (`apiKey`): the Drip API token. This field is secret.
- **Account ID** (`accountId`): the Drip account ID.

The node signs in with the API token as the user name and an empty password (HTTP Basic). The code does not set scopes.

Setup steps:

1. In Drip, open **Settings**, then **User Info**.
2. Copy the API token.
3. Copy the account ID of your Drip account.
4. In zerodot, create a **Drip API token** credential. Enter the API token and the account ID.
5. Save. zerodot checks the credential by reading the account.

## License

AGPL-3.0-only
