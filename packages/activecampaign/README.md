# @zerodot/activecampaign

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/activecampaign/activecampaign.svg" alt="ActiveCampaign logo" width="48" height="48">

Manage contacts, deals, accounts, tags, and lists in ActiveCampaign. Create, sync, get, update, and delete contacts, deals, and accounts. Add and remove tags on contacts, and add contacts to lists. Connect with the API URL and API key of your account.

## Install

In zerodot, go to **System > Nodes** and install **ActiveCampaign**.

Manual: install `@zerodot/activecampaign` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### ActiveCampaign (`activecampaign.api`)

- **Contact**: create, sync, get, get many, update, delete
- **Deal**: create, get, get many, update, delete
- **Account**: create, get, get many, update, delete
- **Tag**: create, get many, add to contact, remove from contact
- **List**: get many, get, add contact, update contact status

**Contacts.** **Create** and **Sync** need **Email**. **Create**, **Sync**, and **Update** also take **First Name**, **Last Name**, **Phone**, and **Additional Fields**. **Sync/Upsert** creates the contact, or updates it if the email already exists. **Get**, **Update**, and **Delete** need **Contact ID**. **Update** sends only the fields you fill in.

**Additional Fields** are added to the request body as they are. Use the keys that the ActiveCampaign API expects. For example, a key `fieldValues` with a list of `{ "field": "1", "value": "x" }` objects sets custom field values.

Empty values are not sent. This applies to empty text, empty fields, and fields that are not set.

**Deals.** **Create** needs **Title**. **Value** is in cents, so `10000` is $100.00. **Currency** is a three-letter code, for example `USD`. **Contact ID**, **Account ID**, **Pipeline ID**, **Stage ID**, and **Owner ID** are sent as text. **Get**, **Update**, and **Delete** need **Deal ID**.

**Accounts.** **Create** needs **Name**. **Create** and **Update** also take **Account URL** and **Additional Fields**. **Get**, **Update**, and **Delete** need **Account ID**.

**Tags.** **Create** needs **Tag Name**. **Tag Type** defaults to `contact`. **Description** is optional. **Add to Contact** needs **Tag ID** and **Contact ID**. **Remove from Contact** needs **Contact Tag ID**. This is the ID of the link between the contact and the tag, not the tag ID. It sends a delete.

**Lists.** **Get** needs **List ID**. **Add Contact** and **Update Contact Status** need **List ID**, **Contact ID**, and **Status**. Both send the same request. The status values are:

- `-1`: Any
- `0`: Unconfirmed
- `1`: Subscribed (default)
- `2`: Unsubscribed
- `3`: Bounced

**Get Many.** Each get many operation reads pages of up to 100 items. Without **Return All**, **Limit** sets the maximum number of items. It defaults to 100 and can be up to 5000. The node reads more pages when the limit is over 100.

With **Return All**, the node reads pages until there are no more items. It stops at 5000 items. The list operations have no search or filter field. The node sends only the page settings.

**Output.** Get many returns an array of the items. Single-item operations return the answer of ActiveCampaign as it is, for example `{ "contact": { ... } }`. A delete with no body in the answer returns `{ "id": "<ID>", "deleted": true }`. Other operations with no body return `{ "success": true }`.

**Destructive operations.** **Delete** removes a contact, deal, or account. **Remove from Contact** removes a tag from a contact. The node does not ask for a confirmation.

**Binary data.** The node does not read or write binary data.

**Limits and errors.** Each call has a timeout, set with **Timeout Ms**. The default is 30000 (30 seconds) and the maximum is 300000. The node does not retry a failed call. It does not follow redirects. An error message includes the status and the ActiveCampaign message. These hints are added for some statuses:

- `401`: the API key was not accepted.
- `403`: the API key may lack access.
- `404`: check the IDs.
- `422`: check the field values.
- `429`: the rate limit was reached. The message includes `Retry-After` when ActiveCampaign sends it.

## Credentials

### ActiveCampaign API (`activecampaign.api`)

- **API URL** (`apiUrl`): the API URL of your account, for example `https://youraccount.api-us1.com`. This value is not secret. The node removes a trailing slash and a `/api/3` suffix, then adds `/api/3`.
- **API Key** (`apiKey`): the API key of your account. This value is secret.

The node does not set scopes. The API key needs access to the resources that you use.

The test of the credential calls `GET /users/me`.

Setup:

1. In ActiveCampaign, open **Settings > Developer**.
2. Copy the API URL and the API key.
3. In zerodot, create an **ActiveCampaign API** credential.
4. Paste the API URL into **API URL** and the API key into **API Key**.
5. Save and test the credential.

## License

AGPL-3.0-only
