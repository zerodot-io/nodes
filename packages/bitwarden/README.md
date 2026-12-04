# @zerodot/bitwarden

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/bitwarden/bitwarden.svg" alt="Bitwarden logo" width="48" height="48">

Manage collections, members, groups, and organization events in Bitwarden. The node calls the Bitwarden Public API for an organization. It lists and gets collections, lists members and groups, and lists organization events. Connect with the client ID and client secret of an organization API key.

## Install

In zerodot, go to **System > Nodes** and install **Bitwarden**.

Manual: install `@zerodot/bitwarden` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Bitwarden (`bitwarden.api`)

- **Collection**: list, get
- **Member**: list
- **Group**: list
- **Event**: list

Each operation sends one request to the Bitwarden Public API. The node has no trigger.

**Collection.** **List** returns one page of collections. **Get** returns one collection. Set **Collection ID** for Get. The ID is required. It is encoded in the URL path.

**Member and group.** **List** returns one page of members or groups. Use **Continuation Token** to get the next page.

**Event.** **List** returns one page of organization events. Use **Start** and **End** to limit the time range. Both use ISO 8601 date-times, for example `2026-01-01T00:00:00.000Z`. Both are optional. The values are sent as they are. Use **Continuation Token** to get the next page.

**Pagination.** The node does not page by itself. Each run returns one page. The answer has a `continuationToken` field when Bitwarden has more items. Put that value in **Continuation Token** of the next run.

**Output.** The output is the JSON answer of Bitwarden. A list answer has a `data` array. A get answer is one object. If Bitwarden sends an empty answer, the output is `{ "success": true }`. The node does not use binary data.

**Requests.** Each run first gets an access token from the identity endpoint. It then sends the API request with that token. The node does not keep the token between runs. A redirect is an error.

**Timeout.** The `timeoutMs` setting sets the limit for each request, including the token request. The default is 30000. The range is 1 to 300000.

**Limits.** The node does not retry. Bitwarden can return status 429 when it limits the rate of requests. The error then says that the rate limit was reached. Try again later.

**Errors.** An error message names the call and the HTTP status. For 401, 403, 404, and 429 it adds a short hint. The message never includes the client secret or the token.

## Credentials

### Bitwarden OAuth2 client credentials (`bitwarden.oauth2`)

- **Client ID** (`clientId`), required. The organization API client ID.
- **Client Secret** (`clientSecret`), required, secret. The organization API client secret.
- **API Base URL** (`apiBaseUrl`), optional. Defaults to `https://api.bitwarden.com`. Set it for a self-hosted or EU cloud instance.
- **Identity Base URL** (`identityBaseUrl`), optional. Defaults to `https://identity.bitwarden.com`. Set it for a self-hosted or EU cloud instance.

The credential uses the OAuth2 client credentials grant with the scope `api.organization`. Testing the credential fetches a token.

Setup:

1. In the Bitwarden Admin Console, create an organization API key for the organization.
2. Copy the client ID and the client secret.
3. In zerodot, create a **Bitwarden OAuth2 client credentials** credential. Paste the client ID and the client secret.
4. For a self-hosted or EU cloud instance, set **API Base URL** and **Identity Base URL**.
5. Test the credential.

## License

AGPL-3.0-only
