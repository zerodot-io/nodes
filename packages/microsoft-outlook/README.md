# @zerodot/microsoft-outlook

Microsoft Outlook node package for zerodot.

## Credential

Create a **Microsoft Outlook OAuth2** credential.

- **Tenant**: Microsoft tenant ID or domain. Use `common` for most accounts.
- **Client ID** / **Client Secret**: from your Microsoft Entra app registration.
- Scopes: `offline_access User.Read Mail.ReadWrite Mail.Send`

Auth URLs:

- Authorize: `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize`
- Token: `https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token`

## Operations

- **Message**: List, Get, Send, Reply
- **Draft**: Create, Send
- **Folder**: List

## Notes

- Microsoft Graph base URL: `https://graph.microsoft.com/v1.0`
- Message and folder list operations support pagination. Enable **Return All** to follow `@odata.nextLink`.
- Message send and reply return an empty object on Graph `202 Accepted` responses.
- Graph throttling (`429`) is retried with `Retry-After` when available.
