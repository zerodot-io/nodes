# @zerodot/salesforce

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/salesforce/salesforce.svg" alt="Salesforce logo" width="48" height="48">

Create, read, update, and delete Salesforce records, and run SOQL queries. Works with accounts, contacts, leads, opportunities, and any other object by its API name. Connect with Salesforce OAuth2.

## Install

In zerodot, go to **System > Nodes** and install **Salesforce**.

Manual: install `@zerodot/salesforce` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Salesforce (`salesforce.api`)

- **Account**: create, get, update, delete, get many
- **Contact**: create, get, update, delete, get many
- **Lead**: create, get, update, delete, get many
- **Opportunity**: create, get, update, delete, get many
- **SObject**: create, get, update, delete (any object, by API name)
- **Query**: execute (SOQL)

**Record IDs and names.** Get, update, and delete need a **Record ID**. Account, Contact, Lead, Opportunity, and SObject use it. SObject also needs **SObject Name**, the Salesforce API name, for example `Account` or `MyObject__c`. A name that does not match the API name rules fails the run.

**Fields.** Create and update take **Fields**, a list of field names and values. Both need at least one field. Field values are sent as they are. Update changes only the fields you send.

**Query.** Execute takes **SOQL**. It is required. Example: `SELECT Id, Name FROM Account WHERE Name LIKE 'Acme%'`. The node sends the query as it is.

**Get Many.** Get Many runs a SOQL query on the object. If **SOQL** is empty, the node uses this query: `SELECT Id, Name, CreatedDate, LastModifiedDate FROM <Object> ORDER BY LastModifiedDate DESC`. Get Many is not available for SObject.

**Limit and Return All.** For Get Many and Query Execute, **Return All** is off by default. With it off, **Limit** sets the most records to return (1 to 10,000, 200 by default). With **Return All** on, the node follows the pages until Salesforce says it is done.

**Pagination.** Salesforce returns query results in pages. The node follows `nextRecordsUrl` until Salesforce says the query is done, or until it has the Limit of records. With Return All off, the Limit still applies.

**Output.**
- Get Many and Query Execute return an array of the records on the `out` port as `data`.
- Create and get return the JSON answer of Salesforce. Create returns `id`, `success`, and `errors`.
- Update and delete return the answer of Salesforce. When Salesforce sends no body, the node returns `{ "success": true }`. For update and delete with a Record ID, it adds `id`.
- Any other empty answer returns `{ "success": true }`.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** Delete removes the record in Salesforce. The node does not ask for confirmation.

**Errors.** A failed call gives the Salesforce error code and message, with the names of the fields it lists. Status 401 says to connect the credential again. Status 403 says to check the user permissions and scopes. Status 404 says to check the record ID, object name, or path. Status 429 says the rate limit was reached.

**API version.** The node uses the Salesforce REST API. The default version is `60.0`. Set **API Version** to use another one, for example `61.0`.

**Timeout.** A request stops after the Timeout, 30 seconds by default and at most 300 seconds. The node does not retry.

**Host.** Calls go to the **Instance URL** of the credential, not to `login.salesforce.com` or `test.salesforce.com`.

## Credentials

- **Salesforce OAuth2** (`salesforce.oauth2`):
  - **Client ID** (`clientId`): the consumer key of a connected app. Not secret.
  - **Client Secret** (`clientSecret`): the consumer secret of the connected app. Secret.
  - **Environment** (`environment`): `production` (`login.salesforce.com`) or `sandbox` (`test.salesforce.com`). Production by default.
  - **Instance URL** (`instanceUrl`): your instance, for example `https://mydomain.my.salesforce.com`. You enter it. It must start with `https://`. zerodot does not fill it in when you connect. Not secret.
  - **Access Token** (`accessToken`), **Refresh Token** (`refreshToken`): set by zerodot after you connect. Secret.
  - **Expires At**, **Token Type**, **Granted Scope**: set by zerodot after you connect.

The OAuth2 flow asks for the scopes `api` and `refresh_token`, with PKCE. The user must also have permission to the objects and fields that the operations use.

Setup steps:

1. In Salesforce, create a connected app with OAuth enabled. Copy its Consumer Key and Consumer Secret.
2. Add the callback URL of zerodot to the connected app. Use the OAuth scopes `api` and `refresh_token`.
3. In zerodot, create a **Salesforce OAuth2** credential. Enter the Client ID and Client Secret.
4. Choose the **Environment**. Use Sandbox for a sandbox org.
5. Connect the account and sign in to Salesforce.
6. Enter your **Instance URL**, for example `https://mydomain.my.salesforce.com`. You can find it in the address of your My Domain in Salesforce Setup.
7. Test the credential. The test calls `/services/data/v60.0/limits`.

## License

AGPL-3.0-only
