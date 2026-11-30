# @zerodot/ghost

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/ghost/ghost.svg" alt="Ghost logo" width="48" height="48">

Manage Ghost posts, pages, tags, tiers, newsletters, offers, members, images, and webhooks with the Admin API, read published content with the Content API, and start a workflow on a Ghost webhook event.

## Install

In zerodot, go to **System > Nodes** and install **Ghost**.

Manual: install `@zerodot/ghost` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Ghost (`ghost.api`)

The **API** field picks the API and the credential type:

- **Admin API**: read and write. It needs the **Ghost Admin API** credential.
- **Content API**: read published content only. It needs the **Ghost Content API** credential.

Admin API resources:

- **Post**: create, get (by ID or slug), get many, update, delete, copy
- **Page**: create, get (by ID or slug), get many, update, delete, copy
- **Tag**: create, get (by ID or slug), get many, update, delete
- **Tier**: create, get, get many, update
- **Newsletter**: create, get, get many, update
- **Offer**: create, get, get many, update
- **Member**: create, get, get many (with a filter), update, delete
- **User**: get (by ID or slug), get many
- **Image**: upload (from binary data of the input, or from an address)
- **Site**: get
- **Webhook**: create, update, delete

Content API resources (read only):

- **Post**, **Page**, **Author**, **Tag**: get (by ID or slug), get many
- **Tier**: get many
- **Settings**: get

Lists have **Return All** (at most 5000 items) and **Limit**. The node follows the pages of Ghost. **List Options** has `filter` (NQL) and `order`. **Options** has `include`, `fields`, and `formats`.

Notes:

- **Content** of a post or page is HTML by default. The node then adds `source=html` to the request. Choose **Lexical** to send the native format of Ghost.
- **Update** of a post or page needs `updated_at`. If **Updated At** is empty, the node gets the item first and uses its value. Tags and authors in an update replace the old ones.
- To publish and send an email, set the status **Published** and **Newsletter Slug** (and **Email Segment**, default `all`) in the Additional Fields. The newsletter must be active.
- To schedule, set the status **Scheduled** and **Published At**.
- **Copy** uses `POST /posts/{id}/copy/` or `POST /pages/{id}/copy/`. The official docs show the page path. The post path is the same in the Ghost code.
- Ghost has no delete call for tiers, newsletters, and offers. Archive a newsletter or an offer with **Status** in Update. Turn off a tier with **Active** in Update.
- The official docs list no delete call for members. The node still has Member > Delete, because the Ghost API accepts `DELETE /members/{id}/`.
- Offer > Update changes only the name, the code, the display title, the display description, and the status. Ghost fixes the other fields (type, amount, cadence, duration, tier) at create.
- Image upload from an address refuses private and local hosts, follows at most 5 redirects, and stops at 25 MB. It gives the `url` of the stored file. **Purpose** is `image`, `profile_image`, or `icon`.
- A webhook has no get call in Ghost. Keep the ID from Create.

When Ghost gives an error, the node fails with the message and a short help text.

### Ghost Trigger (`trigger.ghost`)

Starts a run on a webhook event from Ghost. Events:

- **Site**: changed
- **Post**: added, deleted, edited, published, published edited, unpublished, scheduled, unscheduled, rescheduled
- **Page**: the same events as Post
- **Tag**: added, edited, deleted, added to or removed from a post, added to or removed from a page
- **Member**: added, edited, deleted

The output has `event` and `data` (the body that Ghost sent, for example `post.current` and `post.previous`).

Setup:

1. Choose the events. When the workflow is active, the trigger makes one webhook in Ghost for each event, with the Admin API. When the workflow stops, it removes them. Turn off **Make The Webhooks** if you made the webhooks by hand. Add `?event=<event name>` to the address of each webhook, because Ghost does not send the event name in the body.
2. Put a secret text in the **Webhook Secret** of the credential (required). The trigger sets it on each webhook.

Ghost signs each request with the header `X-Ghost-Signature` (`sha256=<hmac>, t=<timestamp>`). The HMAC-SHA256 is of the body followed by the timestamp, and the key is the secret. The trigger checks it, and refuses a request with a bad signature or a timestamp older than 5 minutes. The **Webhook Secret** is required. Without it, the trigger refuses to make webhooks and refuses all requests. Test listening is not available: publish the workflow to get events.

## Credentials

**Ghost Admin API** (`ghost.adminApi`):

- `url`: the address of the site, for example `https://my-site.ghost.io`.
- `apiKey`: the Admin API key of a custom integration (**Settings > Integrations**). It has the form `id:secret`. The node makes a short token (HS256 JWT, 5 minutes) from it for each request.
- `apiVersion`: the `Accept-Version` header, for example `v5.0`.
- `webhookSecret`: required for the trigger. Ghost signs each webhook request with it.

**Ghost Content API** (`ghost.contentApi`): `url`, `key` (the Content API key of the same integration), and `apiVersion` (the `Accept-Version` header, default `v5.0`). The node sends the key as the `key` query parameter.

The `apiKey`, the `webhookSecret`, and the `key` are secret. The **Test** button reads one tag (Admin API) or the settings (Content API).

## License

AGPL-3.0-only
