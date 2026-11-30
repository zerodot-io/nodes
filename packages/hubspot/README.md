# @zerodot/hubspot

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/hubspot/hubspot.svg" alt="HubSpot logo" width="48" height="48">

Manage HubSpot contacts, companies, deals, tickets, engagements, and contact lists, and start a workflow when a HubSpot app webhook event happens. Use it for CRM sync and sales automation.

## Install

In zerodot, go to **System > Nodes** and install **HubSpot**.

Manual: install `@zerodot/hubspot` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### HubSpot (`hubspot.api`)

Set **Authentication** to **Service Key** or **OAuth2**.

- **Contact**: create or update (upsert), get, get many, get recently created/updated, search, delete
- **Contact List**: add a contact, remove a contact
- **Company**: create, update, get, get many, get recently created/updated, search by domain, delete
- **Deal**: create, update, get, get many, get recently created/updated, search, delete
- **Engagement**: create (call, email, meeting, task), get, get many, delete
- **Ticket**: create, update, get, get many, delete

Notes:

- Lists have **Return All** (at most 5000 items) and **Limit**. The node reads the pages for you.
- The editor loads choices from HubSpot: owners, companies, contacts, deals, tickets, engagements, static contact lists, pipelines and stages, property names, and the values of properties such as lifecycle stage and lead status. You can still type an ID or an internal name, or use an expression. The trigger loads the property names for each event row. For that, connect the developer credential with OAuth2 (the client ID is optional and only for this sign-in). You can also type the name.
- **Custom Properties** take the internal name of the property as the name.
- **Dates** are ISO 8601 text, such as `2025-01-31T10:00:00Z`. The node changes them to the form that HubSpot wants.
- **Contact > Create or Update** can link a company with **Associated Company ID**. When **Simplify Output** is off, the node gets the full profile of the contact and adds `isNew`.
- **Contact > Search** and **Deal > Search** use the CRM search API: up to 3 filter groups (OR), and the filters of a group use AND.
- **Deal > Create** needs a **Deal Stage** ID. **Associated Company IDs** and **Associated Contact IDs** have IDs with commas between.
- **Ticket > Create** and **Update** link companies and contacts with the HubSpot defined associations.
- **Engagement** uses the CRM v3 objects for calls, emails, meetings, and tasks, so every operation has a **Type** field. Create needs at least one metadata field. The task type has **Due Date**. Linked companies, contacts, deals, and tickets use the default association (CRM v4).
- The node uses the current CRM v3 and v4 APIs. **Get Recently Created/Updated** is a CRM search that sorts by the last change (contacts, companies) or the create date (deals). **Contact List** works with static lists (`PUT /crm/v3/lists/{id}/memberships/add|remove`); a contact added by email is found first.
- **Contact > Create or Update** uses the batch upsert with the email as ID property.
- A delete gives `{ "vid": "<id>", "deleted": true }`.

### HubSpot Trigger (`trigger.hubspot`)

Starts a run on an event of a HubSpot app. Choose one or more **Events**:

Company Created, Company Deleted, Company Property Changed, Contact Created, Contact Deleted, Contact Privacy Deleted, Contact Property Changed, Conversation Creation, Conversation Deletion, Conversation New Message, Conversation Privacy Deletion, Conversation Property Change, Deal Created, Deal Deleted, Deal Property Changed, Ticket Created, Ticket Deleted, Ticket Property Changed.

A property change event needs a **Property Name**. For a conversation use `assignedTo`, `isArchived`, or `status`. **Max Concurrent Requests** is at least 5.

When the workflow is published, the trigger removes the old subscriptions and settings of the app, then sets the target address and one subscription for each event. One HubSpot app allows one webhook address, so one app can have only one trigger. A second trigger for the same app replaces the first. If the setup fails, the trigger removes what it made. When the workflow stops, the trigger removes the subscriptions and the settings.

Each request has a signature. When a request has `X-HubSpot-Signature-v3`, only the v3 check counts (HMAC-SHA256 with a timestamp that is at most 5 minutes old). With no v3 header, the trigger checks `X-HubSpot-Signature` (v1: SHA-256 of the client secret and the body). Other requests get status 401.

The output is a list of events. HubSpot gives `objectId`. The trigger renames it to `contactId`, `companyId`, `dealId`, `ticketId`, or `conversationId`.

## Credentials

- **HubSpot service key** (`hubspot.appToken`): `appToken`, the token of a service key (private app) of your account. The **Test** button reads one contact (`GET /crm/v3/objects/contacts?limit=1`). The **Test** button reads one contact (`GET /crm/v3/objects/contacts?limit=1`).
- **HubSpot OAuth2** (`hubspot.oauth2`): `clientId` and `clientSecret` of your public app. The scopes are `crm.lists.write`, `crm.objects.contacts.read/write`, `crm.objects.companies.read/write`, `crm.objects.deals.read/write`, `crm.objects.owners.read`, `crm.schemas.contacts/companies/deals.read`, `forms`, and `tickets`.
- **HubSpot developer API** (`hubspot.developerApi`): `apiKey` (developer API key), `appId`, `clientSecret`, and `clientId`. Only the trigger uses it. Sign in with OAuth2 to load property names in the editor.

The legacy HubSpot API key is not supported. HubSpot ended it.

## License

AGPL-3.0-only
