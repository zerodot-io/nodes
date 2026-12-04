# @zerodot/microsoft-teams

Microsoft Teams node package for zerodot.

## Credential

Create a **Microsoft Teams OAuth2** credential with a Microsoft Entra app registration:

- **Tenant**: Azure AD tenant ID or domain. Use `common` for multi-tenant apps.
- **Client ID**: Application (client) ID.
- **Client Secret**: Client secret value.

The credential uses delegated Microsoft Graph OAuth2 with these scopes:

- `offline_access`
- `User.Read`
- `Team.ReadBasic.All`
- `Channel.ReadBasic.All`
- `ChannelMessage.Read.All`
- `ChannelMessage.Send`
- `Chat.ReadBasic`
- `Chat.ReadWrite`

## Operations

- **Team**: List Joined Teams
- **Channel**: List, Get
- **Channel Message**: Send, Reply, List
- **Chat**: List
- **Chat Message**: Send, List

## Notes

- Microsoft Graph base URL: `https://graph.microsoft.com/v1.0`
- Team, channel, chat, and message IDs are URL-encoded in path segments.
- List operations follow `@odata.nextLink`. Set **Return All** to collect every page.
- Microsoft Graph caps message list `$top` at 50.
- Graph `429` responses are retried using `Retry-After`.
