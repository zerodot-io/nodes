# @zerodot/pipedrive

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/pipedrive/pipedrive.svg" alt="Pipedrive logo" width="48" height="48">

Manage deals, persons, organizations, activities, notes, and leads in Pipedrive. Create, get, list, update, delete, and search records. Connect with a Pipedrive API token and, optionally, your company domain.

## Install

In zerodot, go to **System > Nodes** and install **Pipedrive**.

Manual: install `@zerodot/pipedrive` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Pipedrive (`pipedrive.api`)

- **Deal**: create, get, get many, update, delete, search
- **Person**: create, get, get many, update, delete, search
- **Organization**: create, get, get many, update, delete, search
- **Activity**: create, get, get many, update, delete
- **Note**: create, get, get many, update, delete
- **Lead**: create, get, get many, update, delete, search

**IDs.** Leads use UUID strings. Other resources use numeric IDs. **ID** is required for get, update, and delete.

**Required fields.**
- Deal create needs **Title**.
- Lead create needs **Title**, and **Person ID** or **Organization ID**.
- Person create needs **Name**.
- Organization create needs **Name**.
- Activity create needs **Subject**.
- Note create needs **Content**, and at least one of **Lead ID**, **Person ID**, **Organization ID**, or **Deal ID**.
- Search needs **Search Term**. Search works for deals, persons, organizations, and leads.

For update, only the fields you set are sent. Empty text is not sent. **Title**, **Name**, **Subject**, and **Content** are not required for update.

**API versions.** Deals, persons, organizations, and activities use the Pipedrive API v2. Notes and leads use API v1. Lead search uses API v2.

**Formats.**
- **Expected Close Date** and **Due Date** use `YYYY-MM-DD`.
- **Due Time** uses `HH:MM`, and so does **Duration**.
- **Value** and **Value Amount** are numbers. **Currency** and **Value Currency** are currency codes, for example `USD`.
- For a person, **Email** and **Phone** are saved as the primary work address or number.
- For a note, the four **Pinned To** flags are sent as 1 or 0.

**Search.** **Search Term** is the text to find. The node sends it as the `term` of the search endpoint of Pipedrive. It also sends **Limit**, which is 100 by default. Search allows a **Limit** from 1 to 100, and the node fails with an error above 100 without sending a request. Search makes one request.

**Get many.** **Limit** sets the most items to return. The default is 100. The maximum is 500. The node gets the pages from Pipedrive and stops when it has **Limit** items. **Return All** gets every item of the list, up to 5000 items. A node output has a size limit too. These filters are available:

- Deal: **Status** (`open`, `won`, `lost`, or `deleted`), **Stage ID**, **Pipeline ID**, **Person ID**, **Organization ID**, **Owner ID**
- Person: **Organization ID**, **Owner ID**
- Organization: **Owner ID**
- Activity: **Owner ID**, **Person ID**, **Organization ID**, **Deal ID**, **Lead ID**
- Note: **Person ID**, **Organization ID**, **Deal ID**, **Lead ID**, **User ID**
- Lead: **Person ID**, **Organization ID**, **Owner ID**

**Pagination.** Pipedrive pages are read for you. The node follows the cursor of the v2 lists and the offset of the v1 lists (notes and leads). **Cursor** and **Start** only set where the first page begins. The output has the items only. It does not have the next cursor, so to read more items, raise **Limit**.

**Output.** A **Get Many** operation gives an array of the items on the `out` port. Other operations, search included, give the JSON answer of Pipedrive, for example `{ "success": true, "data": { ... } }`. For an answer with no body, the output is `{ "success": true }`.

**Rate limits.** When Pipedrive answers HTTP 429, the node waits and tries again. It tries up to 3 more times. The wait is the `Retry-After` value of Pipedrive, up to 10 seconds. Without that header the waits are 1, 2, and 4 seconds. If all tries fail, the run stops with an error.

**Errors.** A failed call stops the run with the status and the message of Pipedrive. For 400, 401, 403, 404, and 429 the message also says what to check. The API token is never part of an error message.

**Destructive operations.** **Delete** removes the record with the ID you set.

**Timeout.** The `timeoutMs` field sets the time limit of one call in milliseconds. The default is 30000. The maximum is 300000.

## Credentials

- **Pipedrive API Token** (`pipedrive.apiToken`): two fields.
  - **API Token** (`apiToken`, secret): your personal API token from Pipedrive. Required.
  - **Company Domain** (`companyDomain`): your company domain, for example `acme` or `acme.pipedrive.com`. Without it the node uses `api.pipedrive.com`. A plain name gets `.pipedrive.com` added.

zerodot tests the credential by reading the current user (`/api/v1/users/me`).

Setup:

1. In Pipedrive, open **Settings > Personal preferences > API** and copy your API token.
2. Note your company domain, for example `acme` from `acme.pipedrive.com`.
3. In zerodot, create a **Pipedrive API Token** credential. Paste the token into **API Token** and enter the domain in **Company Domain**.

## License

AGPL-3.0-only
