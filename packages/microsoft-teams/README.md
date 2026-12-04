# @zerodot/microsoft-teams

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/microsoft-teams/microsoft-teams.svg" alt="Microsoft Teams logo" width="48" height="48">

Send and read messages in Microsoft Teams through Microsoft Graph. List the teams you have joined, list and get channels, send and reply to channel messages, and list and send chat messages. Connect with a Microsoft sign-in.

## Install

In zerodot, go to **System > Nodes** and install **Microsoft Teams**.

Manual: install `@zerodot/microsoft-teams` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Microsoft Teams (`microsoft_teams.api`)

- **Team**: list joined teams
- **Channel**: list, get
- **Channel Message**: send, reply, list
- **Chat**: list
- **Chat Message**: send, list

**Team.** List Joined Teams gives the teams of the signed-in user.

**Channel.**

- **List** needs **Team ID**. It gives the channels of the team. The editor does not show **Channel ID** here.
- **Get** needs **Team ID** and **Channel ID**. It gives one channel.

**Channel Message.**

- **Send** needs **Team ID**, **Channel ID**, and **Content**.
- **Reply** needs **Team ID**, **Channel ID**, **Message ID** (the message to reply to), and **Content**.
- **List** needs **Team ID** and **Channel ID**.

**Chat.** List gives the chats of the signed-in user.

**Chat Message.**

- **Send** needs **Chat ID** and **Content**.
- **List** needs **Chat ID**.

**Content Type** is HTML or Text, and HTML is the default. It applies to Send and Reply. **Content** is the body of the message.

**Behavior notes**

- **Required fields.** The node checks the IDs and the content before it calls Graph. Each error names the field that is missing.
- **Search and filter.** The node has no search or filter. The lists are the items that Graph returns for the signed-in user or the team or channel.
- **Limit and Return All.** **Limit** (1 to 50, 50 by default) is applied to the result. Chat List and the message lists also send it as `$top`. Joined Teams and Channel List do not, because Microsoft Graph does not accept `$top` on them. The node follows `@odata.nextLink` until it has **Limit** items, then cuts the list there. The field description says that Graph caps message lists at 50. Turn on **Return All** to follow `@odata.nextLink` and get every item. With **Return All**, the list is not cut at **Limit**.
- **Output shape.** The node calls Microsoft Graph v1.0. IDs are URL-encoded in the path. A list gives an array of the items, with no wrapper. Get gives the channel. Send and Reply give the message that Graph created. When Graph gives no body, the output is `{ "success": true }`.
- **Binary data.** The node does not read or write files or other binary data.
- **Destructive operations.** Send and Reply post messages in Teams for real. The node has no edit or delete operation.
- **Timeouts.** Each Graph call stops after **timeoutMs** (30000 by default, up to 300000).
- **Retries.** A `429` response is retried up to 3 times. The wait is the `Retry-After` value, up to 30 seconds. Without the header, the wait is 1, 2, and 4 seconds. Other errors are not retried.
- **Tokens.** The node uses the stored access token until one minute before it ends. Then it gets a new token with the refresh token. The new token is kept in memory only.
- **Errors.** A Graph error gives the action, the HTTP status, Graph's error code, and Graph's message. For `401`, `403`, `404`, and `429`, the message adds a short hint. A `403` hint points to the permissions and to admin consent.

## Credentials

### Microsoft Teams OAuth2 (`microsoft_teams.oauth2`)

- **Tenant** (`tenant`): the Azure AD tenant ID or domain. The default is `common`. Use `common` for multi-tenant apps. The sign-in and the token refresh both use this tenant.
- **Client ID** (`clientId`): the Application (client) ID of the app.
- **Client Secret** (`clientSecret`): required and secret. The client secret value of the app.
- **Access token**, **refresh token**, **expires at**, **token type**, and **granted scope**: written by zerodot after the sign-in. The access token and the refresh token are secret.

The node asks for these delegated scopes:

- `offline_access`
- `User.Read`
- `Team.ReadBasic.All`
- `Channel.ReadBasic.All`
- `ChannelMessage.Read.All`
- `ChannelMessage.Send`
- `Chat.ReadBasic`
- `Chat.ReadWrite`

The sign-in uses PKCE. The credential test calls `GET /v1.0/me?$select=id,displayName`.

Setup:

1. In the Microsoft Entra admin center, register an application.
2. Copy the **Application (client) ID** into **Client ID**.
3. Create a client secret for the app. Copy its value into **Client Secret**.
4. Under API permissions, add the delegated Microsoft Graph permissions listed above.
5. Grant admin consent for the permissions if your tenant needs it. A `403` error from Graph points to this.
6. Set **Tenant** to `common`, or to your tenant ID for a single-tenant app.
7. Connect the credential in zerodot and sign in with the Microsoft account that is a member of the teams and chats you want to use.

## License

AGPL-3.0-only
