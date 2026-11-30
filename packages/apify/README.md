# @zerodot/apify

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/apify/apify.svg" alt="Apify logo" width="48" height="48">

Run Apify Actors and tasks, get runs, dataset items, and key-value store records, fetch web pages, and start a workflow when a run of an Actor or task ends. Use it for web scraping and data extraction.

## Install

In zerodot, go to **System > Nodes** and install **Apify**.

Manual: install `@zerodot/apify` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Apify (`apify.api`)

- **Actor**: run, run and get dataset, send Server Actor request, web fetch, get last run
- **Actor Run**: get, get many, get many for Actor, abort
- **Actor Task**: run, run and get dataset
- **Dataset**: get items
- **Key-Value Store**: get record

Set **Authentication** to **API Key** or **OAuth2**, then pick the credential of that type.

An Actor, a task, a run, a dataset, or a store is set by its ID. For an Actor or a task, `username~name` works too. For an Actor, a task, or a run, you can also paste a URL from Apify Console, and the node takes the ID from it.

- **Run** (Actor) starts the Actor with **Input JSON**. The input is a JSON object. Fields that you leave out use the defaults of the input schema of the Actor. **Wait for Finish** is on by default: the node reads the run until it ends (it can succeed or fail) and gives the run. When it is off, the node gives the run right after the start. The node waits at most the timeout of the run plus 5 minutes, or 24 hours when the run has no timeout.
- **Run and Get Dataset** always waits. It fails when the run does not end with the status `SUCCEEDED`. When it succeeds, it gives the items of the default dataset of the run, one item for each dataset item.
- **Timeout**, **Memory**, **Maximum Cost per Run (USD)**, and **Build Tag** go to the run. **Memory** is 1024 MB by default. For an Actor, the node looks up the build number of the **Build Tag** (or of the default build) before it starts the run.
- **Actor Task** has **Use Custom Body**. Off: the task runs with its saved input. On: **Input JSON** replaces the fields of the saved input.
- **Send Server Actor Request** sends one HTTP request to the server of an Actor that has a server interface (standby mode), without a run. Set **Method**, **Path**, **Query Parameters**, and **Body**. The node never sends this request twice, because it can cost money. The answer is `{ status, contentType, body }`. A binary answer is not supported. The token goes only to hosts that end with `.apify.actor`.
- **Web Fetch** gets one URL through the Web Fetch Actor. **Formats** are markdown (default), HTML, text, links, and raw. **Headers** are optional. The answer is the answer of the Actor.
- **Get Last Run** gets the last run of an Actor, with the **Status** filter (`SUCCEEDED` by default).
- **Get Many** (all runs of the account) and **Get Many for Actor** have **Offset**, **Limit** (50 by default), **Desc** (on by default, newest first), and **Status**. **Get Many** uses `SUCCEEDED` when **Status** is empty. **Get Many for Actor** uses all statuses.
- **Abort** stops a run. **Graceful** gives the Actor time to finish its current work.
- **Get Items** reads a dataset with **Offset**, **Limit**, and the **Fields** and **Omit** options (field names with commas between).
- **Get Record** gets the record of a key. JSON and text go in `data`. Other types go in the binary data `data`. The output also has `storeId`, `recordKey`, and `contentType`.

The node tries a call again after HTTP 429 and 5xx, with waits of 1, 2, 4, and 8 seconds (5 tries). It also tries a GET again after a network error. It never tries a POST again after a network error, so one run does not start two times. When Apify gives an error, the node fails with its message. An Actor that needs a permission approval gives the link to approve it.

Not in this node: the lists to pick an Actor or a store, and the input fields from the input schema of an Actor. Set the ID and write the input as JSON.

### Apify Trigger (`trigger.apify`)

Starts a run when a run of an Actor or a task ends. Set **Resource to Watch** (**Actor** or **Task**), the **Actor** or the **Saved Tasks Name or ID**, and the **Event Type**:

- **Succeeded** (default), **Failed**, **Timed Out**, **Aborted**
- **Any**: all four events

When the workflow is published, the trigger makes the webhook at Apify (`POST /v2/webhooks`) with the Actor or task as the condition. When the workflow stops, the trigger removes the webhook. You do not set anything in Apify Console. The address of the trigger must be reachable from the internet.

The output is the body that Apify sends: `{ userId, createdAt, eventType, eventData, resource }`. `resource` is the run. The trigger ignores an event that you did not select.

Apify has no signature for webhooks. The address of the trigger has a secret token, so keep the address private.

## Credential

- **Apify API key** (`apify.apiKey`): `apiKey` is an API token from **Apify Console > Settings > API & Integrations**. The token is secret. The **Test** button calls `GET /v2/users/me`.
- **Apify OAuth2** (`apify.oauth2`): sign in with an Apify account (authorization code with PKCE, scopes `profile` and `full_api_access`). It needs the `clientId` of an OAuth app. zerodot keeps and refreshes the tokens.

## License

AGPL-3.0-only
