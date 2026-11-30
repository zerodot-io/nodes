# @zerodot/beehiiv

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/beehiiv/beehiiv.svg" alt="beehiiv logo" width="48" height="48">

Manage beehiiv subscriptions, posts, segments, custom fields, automations, and tiers, and start a workflow on a subscription or post event. Use it to grow and sync a newsletter audience.

## Install

In zerodot, go to **System > Nodes** and install **beehiiv**.

Manual: install `@zerodot/beehiiv` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### beehiiv (`beehiiv.api`)

All resources except Publication > Get Many need the **Publication ID** (starts with `pub_`). Use Publication > Get Many to find it. The ID is in the node and not in the credential, so one credential can serve many publications.

- **Subscription**: create, get (by ID or by email), get many, update (by ID or by email), delete, add tags, remove tags
- **Post**: create, get, get many, delete
- **Publication**: get, get many
- **Segment**: get, get many, get subscribers, delete
- **Custom Field**: create, get many, update, delete
- **Automation**: get many, add subscriber (by email or by subscription ID)
- **Tier**: get many
- **Referral Program**: get the milestones and rewards

Lists have **Return All** (at most 5000 items) and **Limit**. The node follows the cursor of beehiiv, or the page numbers when an endpoint has no cursor. Use **Expand** to add data such as stats, custom fields, tags, or post content. Use **Additional Fields** to set the optional fields of Create and Update. Custom field values go in the **Custom Fields** list of the Additional Fields: the name is the name of an existing custom field.

Notes:

- **Post > Create** uses the Send API of beehiiv. It is only for publications on the Pro and Enterprise plans. The content is HTML in **Body Content**. beehiiv makes the post in the background, so Post > Get can answer with "not ready". The node waits and tries again a few times.
- **Subscription > Delete** cannot be undone. When you can, unsubscribe in Update instead.
- Add Subscriber needs an automation with an **Add by API** trigger.
- Post > Delete archives a post that is sent, and deletes a draft.
- This node does not create segments. Create them in beehiiv.

When beehiiv gives an error, the node fails with the message, the error code, and a short help text. A rate limit (HTTP 429) gives the time to wait. The limit is 30 (Free), 180 (Lite), 500 (Pro), or 800 (Enterprise) requests each minute.

### beehiiv Trigger (`trigger.beehiiv`)

Starts a run on a webhook event from beehiiv. Webhooks need the Lite plan or higher. Events:

- **Subscription**: created, confirmed, deleted, upgraded, downgraded, paused, resumed, and tier added, removed, paused, or resumed
- **Post**: sent, updated, scheduled
- **Newsletter list**: subscribed, unsubscribed, paused, resumed
- **Survey**: response submitted
- **Podcast**: episode published, updated, archived, or deleted, and private feed activated, deactivated, or access revoked

The output has `uid`, `type`, `timestamp`, and `data` (the subscription, the post, and so on).

Setup:

1. Set the **Publication ID** and the events. When the workflow is active, the trigger makes the webhook in beehiiv. When the workflow stops, it removes the webhook. Turn off **Make The Webhook** if you made the webhook by hand in **Settings > Webhooks**, with the address of the trigger.
2. beehiiv does not give the signing secret in the API. Open the webhook in **Settings > Webhooks**, copy the **Signing Secret** (`whsec_…`), and put it in the **Webhook Signing Secret** of the credential.

beehiiv sends webhooks through Svix. The trigger checks the `svix-id`, `svix-timestamp`, and `svix-signature` headers (HMAC-SHA256, 5 minute tolerance) and refuses a request that has no valid signature. It also ignores a message ID that it saw before. Without the signing secret, the trigger refuses all requests. Test listening is not available: publish the workflow to get events.

## Credential

**beehiiv API key** (`beehiiv.apiKey`): `apiKey` from **Settings > Integrations > API** in beehiiv, and the optional `webhookSecret` for the trigger. Both are secret. The **Test** button reads the list of publications.

## License

AGPL-3.0-only
