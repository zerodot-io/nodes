# @zerodot/zoho-crm

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/zoho-crm/zoho-crm.svg" alt="Zoho CRM logo" width="48" height="48">

Get, list, create, update, delete, and search leads, contacts, accounts, and deals in Zoho CRM. Connect with a Zoho OAuth2 client and the region of your Zoho CRM account.

## Install

In zerodot, go to **System > Nodes** and install **Zoho CRM**.

Manual: install `@zerodot/zoho-crm` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Zoho CRM (`zoho-crm.api`)

The node uses the Zoho CRM v8 REST API.

- **Lead**: get, get many, create, update, delete, search
- **Contact**: get, get many, create, update, delete, search
- **Account**: get, get many, create, update, delete, search
- **Deal**: get, get many, create, update, delete, search

**Get.** Set **Record ID**. The output is the record.

**Get Many.** Lists the records of the module. **Fields** sets the Zoho API field names to return, separated by commas. If it is empty, the node uses these defaults:

- Lead: `Last_Name,First_Name,Email,Company`
- Contact: `Last_Name,First_Name,Email,Account_Name`
- Account: `Account_Name,Website,Phone`
- Deal: `Deal_Name,Stage,Amount,Closing_Date`

**Create and update.** The **Fields** input is the record. Use Zoho API field names as keys, for example `Last_Name` for a lead. **Update** also needs **Record ID**. The node sends one record per run.

**Delete.** Set **Record IDs** to the IDs to delete, separated by commas. The node sends all IDs in one request.

**Search.** Set **Search By** to one of these:

- **Criteria**: a Zoho criteria string, for example `((Last_Name:equals:Smith))`
- **Email**, **Phone**, or **Word**: the value to search for

**Output.**

- Get returns the record. If Zoho returns more than one record, the output is the whole answer.
- Get Many and Search return an array of records. A search with no matches returns an empty array.
- Create, update, and delete of one record return its result, with a `code`, a `status`, and `details` such as the ID. A delete of several records returns the whole answer. If Zoho returns no result, the output is the whole answer or `{ "success": true }`.

**Errors.** If Zoho returns an error status, or reports an error for a record in create, update, or delete, the run fails with the message from Zoho. The error text never has the token.

**Return All and Limit.** For Get Many and Search, **Limit** sets the number of records to return when **Return All** is off. The default is 100. The maximum is 5000. When **Return All** is on, the node returns up to 5000 records.

**Pagination.** The node asks for up to 200 records per page. It uses the `page_token` from Zoho when Zoho sends one. Otherwise it counts pages with `page`.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Delete** removes the records listed in **Record IDs**.

**Limits.** Zoho limits the number of requests. A rate limit answer (HTTP 429) fails the run with a message. The node does not retry. The **Timeout** field sets the time limit for each request. It is 30 seconds by default and can be up to 300 seconds.

## Credentials

### Zoho CRM OAuth2 (`zoho-crm.oauth2`)

- **Region** (`region`): the Zoho data center of your CRM account. The options are `us` (default), `au`, `eu`, `in`, `cn`, `jp`, `sa`, and `ca`. The region sets the accounts server and the API server. This field is not secret.
- **Client ID** (`clientId`): the client ID of your Zoho OAuth client. This field is not secret.
- **Client Secret** (`clientSecret`, secret): the client secret of your Zoho OAuth client.
- **Access Token** (`accessToken`, secret): filled in when you sign in. The node does not ask for it.
- **Refresh Token** (`refreshToken`, secret): filled in when you sign in. The node does not ask for it.
- **Expires At** (`expiresAt`): the expiry time of the access token in ISO 8601 format. Filled in when you sign in.
- **Token Type** (`tokenType`): the token type from the Zoho token answer. Filled in when you sign in.
- **API Domain** (`apiDomain`): the API server from the Zoho token answer. If it is empty, the node uses the API server of the region.

Scopes:

- `ZohoCRM.modules.leads.ALL`
- `ZohoCRM.modules.contacts.ALL`
- `ZohoCRM.modules.accounts.ALL`
- `ZohoCRM.modules.deals.ALL`
- `ZohoCRM.users.READ`

The sign-in asks for offline access and a consent prompt.

Setup:

1. In the Zoho API Console for your region, create an OAuth client.
2. Give the client the five scopes listed above.
3. In zerodot, create a **Zoho CRM OAuth2** credential. Choose the **Region** of your Zoho CRM account.
4. Enter the **Client ID** and the **Client Secret** of the OAuth client.
5. Sign in with your Zoho account. zerodot stores the tokens in the credential.
6. Save the credential. The credential test calls `GET /crm/v8/users?type=CurrentUser`.

## License

AGPL-3.0-only
