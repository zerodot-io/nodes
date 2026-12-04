# @zerodot/jira

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/jira/jira.svg" alt="Jira logo" width="48" height="48">

Create, get, update, assign, transition, and search issues. Add and list comments on an issue. Get and list projects. Search users and get the current user. The node calls the Jira Cloud REST API v3 with an API token or with OAuth2.

## Install

In zerodot, go to **System > Nodes** and install **Jira**.

Manual: install `@zerodot/jira` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Jira (`jira.api`)

- **Issue**: get, create, update, assign, get transitions, transition, search
- **Issue Comment**: add, get many
- **Project**: get, get many
- **User**: search, get current
- **Myself**: get

**Authentication.** Choose **API Token** or **OAuth2** in **Authentication**. The node uses the credential type that matches the choice.

**Issue.**

- **Get** reads `/issue/<ID or key>`. Set **Fields** and **Expand** to limit the answer. Both take names with commas between.
- **Create** sends a `POST` to `/issue`. Set **Project Key**, **Issue Type ID** or **Issue Type Name**, and **Summary**. You can also set **Description**, **Labels**, **Priority Name**, **Due Date**, and **Assignee Account ID**.
- **Update** sends a `PUT` to `/issue/<ID or key>`. It sends only the fields that you set. It can change **Summary**, **Description**, **Labels**, **Priority Name**, **Due Date**, and **Assignee Account ID**. Empty text fields are not sent. The exception is **Assignee Account ID**: when it is set to an empty value, Create and Update send no assignee, which unassigns the issue.
- **Assign** sends a `PUT` to `/issue/<ID or key>/assignee`. Set **Assignee Account ID**. Use an empty value to unassign the issue.
- **Get Transitions** reads `/issue/<ID or key>/transitions`. Use it to find a **Transition ID**.
- **Transition** sends a `POST` to `/issue/<ID or key>/transitions` with **Transition ID**.
- **Search** reads `/search/jql` with **JQL**. Set **Fields** and **Expand** as in Get.

**Issue Comment.**

- **Add** sends a `POST` to `/issue/<ID or key>/comment` with **Comment Body**.
- **Get Many** reads `/issue/<ID or key>/comment`. Set **Start At**, **Order By**, and **Expand**.

**Project.**

- **Get** reads `/project/<ID or key>`.
- **Get Many** reads `/project/search`. Set **Query**, **Order By**, and **Start At**.

**User.**

- **Search** reads `/user/search`. Set **Query** to search text. **Account ID** is optional.
- **Get Current** reads `/myself`.

**Myself.** **Get** reads `/myself`. It gives the same answer as **User > Get Current**.

**Required fields and formats.**

- Issue **Get**, **Update**, **Assign**, **Get Transitions**, and **Transition** need **Issue ID or Key**, for example `PROJ-123`.
- Issue **Create** needs **Project Key**, **Summary**, and either **Issue Type ID** or **Issue Type Name**.
- Issue **Assign** needs **Assignee Account ID**. An empty value unassigns the issue. The field must be set, even if it is empty.
- Issue **Transition** needs **Transition ID**.
- Issue **Search** needs **JQL**.
- Comment **Add** needs **Comment Body**.
- Project **Get** needs **Project ID or Key**, for example `PROJ`.
- **Labels** are names with commas between.
- **Due Date** is sent as you enter it. The format is `YYYY-MM-DD`.
- **Priority Name** is a name, for example `High`.

**Text and ADF.** **Description** and **Comment Body** accept plain text. The node converts plain text to Atlassian Document Format (ADF). Each line becomes a paragraph, and an empty line becomes an empty paragraph. You can also enter an ADF document as JSON. The node sends it as it is when the value starts with `{` and its type is `doc`. Other JSON is treated as plain text.

**JQL example.** Search with JQL, for example:

```
project = PROJ AND status = "In Progress" ORDER BY created DESC
```

**Pagination.**

- Issue **Search**, Project **Get Many**, and Comment **Get Many** read pages until they have the number of items in **Limit**. The default **Limit** is 50. The maximum is 5,000. With **Return All** on, the node reads up to 5,000 items.
- Each request asks Jira for up to 100 items. **Max Results** sets a smaller page size, up to 100. The node still reads pages until it has the number of items in **Limit**.
- Issue **Search** uses the token pagination of `/search/jql`.
- Project **Get Many** and Comment **Get Many** use **Start At** as the first index, then move the index on by the number of items read.
- The node does not return the page token or the index. Each run reads from the start, or from **Start At** where it applies.

**Output shape.**

- Issue **Search**, Project **Get Many**, and Comment **Get Many** return an array of items. Project items come from `values`. Comments come from `comments`. Issue search items come from `issues`.
- All other operations return the JSON object from Jira.
- When Jira sends an empty answer, the node returns `{ "success": true }`.
- When Jira sends a 2xx answer that is not JSON, for example a login page, the node fails. It does not treat the answer as success.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** **Update** changes the fields that you set on an issue. **Assign** and **Transition** change the issue. **Add** adds a comment. The node has no delete operation.

**Timeout.** Every request has a timeout. **Timeout** (`timeoutMs`) is 30,000 ms by default. It can be set from 1 to 300,000 ms. A request that takes longer fails.

**Retries.** When Jira answers with 429, the node waits and tries again. It makes up to 5 attempts in all. It uses the `Retry-After` header when Jira sends it, up to 60 seconds. Otherwise it waits 1, 2, 4, and 8 seconds. After the last attempt it fails.

**Redirects.** The node does not follow redirects. A redirect is an error.

**Errors.** An error has the status code and the messages from Jira. For 401, 403, 404, and 429 the node adds a short hint. Error messages do not include the credential.

## Credentials

### Jira API token (`jira.apiToken`)

Used when **Authentication** is **API Token**.

- **Email** (`email`): the email address of the Atlassian account. Not secret.
- **API Token** (`apiToken`): the API token of the account. The token is secret.
- **Domain** (`domain`): the Jira site. For example `acme.atlassian.net`. If you enter only a name without a dot, such as `acme`, the node uses `acme.atlassian.net`. You can also enter a full URL.

The node sends the email and the token as Basic authentication. The credential test calls `GET /rest/api/3/myself`, with a timeout of 10 seconds.

Setup steps:

1. Sign in to your Atlassian account and create an API token.
2. Copy the token. Keep it secret.
3. In zerodot, create a **Jira API token** credential. Enter the **Email**, the **API Token**, and the **Domain** of your Jira site.
4. Save the credential and run the test.

### Jira OAuth2 (`jira.oauth2`)

Used when **Authentication** is **OAuth2**.

- **Client ID** (`clientId`): the client ID of your OAuth app. Not secret.
- **Client Secret** (`clientSecret`): the client secret of your OAuth app. This value is secret.
- **Cloud ID** (`cloudId`): the Jira Cloud ID of the site. Required. The node uses it in the API URL, `https://api.atlassian.com/ex/jira/<cloud ID>/rest/api/3`.
- **Site URL** (`siteUrl`): optional. The node does not use it in requests.
- **Scope** (`scope`): optional. Separate scopes with spaces or commas. If you leave it empty, the node asks for `read:jira-work`, `write:jira-work`, `read:jira-user`, and `offline_access`.
- **Access token, refresh token, expiry, token type, and granted scope**: set by zerodot after you sign in. You do not enter them. The access token and the refresh token are secret.

The node sends the access token as a Bearer token. The credential test calls `GET /rest/api/3/myself`. The node fails if the account is not connected.

Setup steps:

1. Create an OAuth 2.0 app for Atlassian and note its client ID and client secret.
2. In zerodot, create a **Jira OAuth2** credential. Enter the **Client ID**, the **Client Secret**, and the **Cloud ID** of the site.
3. Optionally enter a **Scope**. Leave it empty to use the default scopes.
4. Sign in with an Atlassian account to connect the credential.
5. Save the credential and run the test.

## License

AGPL-3.0-only
