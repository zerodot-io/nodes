# @zerodot/sendy

Sendy node package for zerodot.

## Credential

Create a **Sendy API** credential with:

- **Base URL**: Your Sendy installation URL, for example `https://sendy.example.com`
- **API Key**: The API key from your Sendy **Settings** page

## Operations

- **Subscriber**: Subscribe, Unsubscribe, Subscription Status, Active Subscriber Count, Delete
- **Campaign**: Create

## Notes

- Sendy is self-hosted. The node sends form-encoded POST requests to your Sendy installation.
- List IDs and brand IDs are the encrypted IDs shown in Sendy.
- Subscribe and unsubscribe use the `boolean=true` response mode for plain-text API responses.
- Campaign create can create a draft, send immediately, or schedule a campaign depending on the provided fields.
