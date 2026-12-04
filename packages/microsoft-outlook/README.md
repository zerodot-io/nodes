# @zerodot/microsoft-outlook

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/microsoft-outlook/microsoft-outlook.svg" alt="Microsoft Outlook logo" width="48" height="48">

Send, read, reply to, and draft email in Microsoft Outlook through Microsoft Graph. List and get messages, send and reply, create and send drafts, and list mail folders. Connect with a Microsoft sign-in.

## Install

In zerodot, go to **System > Nodes** and install **Microsoft Outlook**.

Manual: install `@zerodot/microsoft-outlook` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Microsoft Outlook (`microsoft_outlook.api`)

- **Message**: list, get, send, reply
- **Draft**: create, send
- **Folder**: list

**Message list.** Lists the messages of a folder. **Folder ID** is `Inbox` by default. It also takes a well-known name, such as `SentItems` or `Drafts`, or the ID of a folder. **Top** sets the number of messages per page, from 1 to 1000. Default 10. **Filter** takes an OData `$filter` expression, for example `isRead eq false`. Turn on **Return All** to get every message.

**Message get.** Needs **Message ID**. **Body Type** sets the format of the body, Text or HTML. The node sends this as the `Prefer: outlook.body-content-type` header.

**Message send.** Needs **To** and **Subject**. **CC**, **BCC**, **Body**, and **Body Type** are optional. **Save to Sent Items** is on by default. The node sends the message with Microsoft Graph `sendMail`.

**Message reply.** Needs **Message ID**. **Comment** is optional. The node sends the reply with the reply endpoint of Microsoft Graph. The comment is sent only when it is not empty.

**Draft create.** Needs **To** and **Subject**. It takes the same **CC**, **BCC**, **Body**, and **Body Type** as Send. It creates a draft. It does not send it.

**Draft send.** Needs **Message ID**, the ID of a draft. It sends the draft.

The editor shows **Message ID** for message get, message reply, and draft send. It shows **To**, **Subject**, **CC**, **BCC**, **Body**, and **Body Type** for message send and draft create only. The node ignores any value in a field that its operation does not use.

**Folder list.** Lists the mail folders, including hidden folders. **Top** and **Return All** work as in Message list.

**Recipients.** Write addresses with commas between them. A name works: `Nathan Doe <nate@example.com>`. A name in quotes works too.

**Behavior notes**

- **Required fields.** The node checks the fields before it calls Graph. A message send without **To** or **Subject** fails before the call. Each error names the field.
- **Search and filter.** Only Message list has a filter. It is passed to Graph as `$filter`. Use an OData expression, for example `isRead eq false` or `hasAttachments eq true`.
- **Pagination.** Message list and Folder list give one page by default. Turn on **Return All** to follow `@odata.nextLink` and get every item. The output is then the answer with all items in `value`. Without it, the output is the answer as Graph gives it, which can include `@odata.nextLink`.
- **Output shape.** The node calls Microsoft Graph at `https://graph.microsoft.com/v1.0`. A list gives the answer of Graph, with `value` as the list of items. Get gives the message. Send and reply give an empty object, because Graph answers `202 Accepted` with no body. Draft create gives the draft. Draft send gives an empty object.
- **Binary data.** The node does not read or write attachments or other binary data.
- **Destructive operations.** Send and Draft send send email for real. The node has no delete or move operation.
- **Timeouts.** Each Graph call stops after **timeoutMs** (30000 by default, up to 300000).
- **Retries.** A `429` response is retried up to 3 times. The wait is the `Retry-After` value when Graph sends one. Otherwise it is 1, 2, and 4 seconds. Other errors are not retried.
- **Tokens.** The node uses the stored access token until one minute before it ends. Then it gets a new token with the refresh token. The new token is kept in memory only.
- **Errors.** A Graph error gives the action, the HTTP status, Graph's error code, and Graph's message. For `400`, `401`, `403`, `404`, and `429`, the message adds a short hint.

## Credentials

### Microsoft Outlook OAuth2 (`microsoft_outlook.oauth2`)

- **Tenant** (`tenant`): the Microsoft tenant ID or domain. The default is `common`. The sign-in page and the token refresh both use this tenant.
- **Client ID** (`clientId`): the Application (client) ID of your Microsoft app registration.
- **Client Secret** (`clientSecret`): required and secret. The client secret value of the app.
- **Access token**, **refresh token**, **expires at**, **token type**, and **granted scope**: written by zerodot after the sign-in. The access token and the refresh token are secret.

The node asks for these scopes: `offline_access`, `User.Read`, `Mail.ReadWrite`, and `Mail.Send`. The sign-in uses PKCE. The credential test calls `GET /v1.0/me?$select=id,displayName,mail,userPrincipalName`.

Setup:

1. In the Microsoft Entra admin center, register an application.
2. Copy the **Application (client) ID** into **Client ID**.
3. Create a client secret for the app. Copy its value into **Client Secret**.
4. Under API permissions, add the delegated Microsoft Graph permissions `User.Read`, `Mail.ReadWrite`, and `Mail.Send`.
5. For **Tenant** `common`, set the supported account types of the app to allow more than your own tenant. For a single tenant, enter its tenant ID or domain in **Tenant**. The sign-in and the token refresh then use that tenant.
6. Connect the credential in zerodot and sign in with the Microsoft account whose mail you want to use.

## License

AGPL-3.0-only
