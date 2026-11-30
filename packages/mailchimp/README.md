# @zerodot/mailchimp

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mailchimp/mailchimp.svg" alt="Mailchimp logo" width="48" height="48">

Manage Mailchimp audience members, tags, groups, and campaigns, and start a workflow when someone subscribes, unsubscribes, changes a profile, or a campaign is sent. Use it for newsletters and list sync.

## Install

In zerodot, go to **System > Nodes** and install **Mailchimp**.

Manual: install `@zerodot/mailchimp` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Mailchimp (`mailchimp.api`)

- **Member**: create, update, get, get many, delete
- **Member Tag**: add tags (create), remove tags (delete)
- **List Group**: get many (group categories, or the groups of one category)
- **Campaign**: get, get many, send, replicate, resend, delete

Set **List ID** from your audience: **Audience > Settings > Audience name and defaults**. A member is found by its email address. The node makes the subscriber hash (MD5 of the lowercase address) for you.

- **Create** and **Update** set the status, email type, merge fields, interests (groups), language, VIP, location, IP addresses, and timestamps. Update uses PUT: when the email is not in the list, Mailchimp adds the member with **Status If New**. **Create** can add tags.
- **Delete** archives the member. Turn on **Delete Permanent** to delete the member for always.
- **Member Tag** has **Is Syncing**. On: the change does not start automations.
- **Get Many** members can filter by status, email type, and the last changed and opt-in times. **Get Many** campaigns can filter by status, list, create and send times, and can sort.
- **List Group** with an empty **Category ID** gives the categories. With a category ID it gives the groups (interests) of that category.
- **Resend** makes a new campaign for the members that did not open a sent campaign. Send the new campaign after that.
- A list can return all items (at most 5000) or a limit.

When Mailchimp gives an error, the node fails with the title, the detail, and the fields that Mailchimp names. A rate limit (HTTP 429) gives the time to wait from `Retry-After` when Mailchimp sends it.

### Mailchimp Trigger (`trigger.mailchimp`)

Starts a run on an event of an audience. Set **List ID**, the **Events**, and the **Sources**:

- **Events**: Subscribe, Unsubscribe, Profile Updated, Cleaned, Email Address Changed, Campaign Sent
- **Sources**: By a Subscriber, By an Admin, By the API

When the workflow is published, the trigger makes the webhook at Mailchimp (`POST /lists/{id}/webhooks`). When the workflow stops, the trigger removes the webhook. You do not set anything in Mailchimp. The address of the trigger must be reachable from the internet.

Mailchimp sends a form with bracket keys, such as `data[merges][FNAME]`. The trigger changes it to nested JSON. The output is `{ type, firedAt, data }`, and `data` depends on the event. For example, a subscribe event has `data.email` and `data.merges.FNAME`.

Mailchimp has no signature for webhooks. The address of the trigger has a secret token, so keep the address private. The trigger ignores events for other audiences. Mailchimp checks a new webhook with a GET request, and the trigger answers it with status 200.

## Credential

**Mailchimp API key** (`mailchimp.apiKey`): `apiKey` from **Profile > Extras > API keys**. The key is secret. The end of the key is the data center (for example `-us21`), and the node uses it to find the API host. The **Test** button calls `GET /ping`. OAuth2 is not supported.

## License

AGPL-3.0-only
