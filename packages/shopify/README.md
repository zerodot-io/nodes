# @zerodot/shopify

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/shopify/shopify.svg" alt="Shopify logo" width="48" height="48">

Manage Shopify orders and products, and start a workflow when a store event happens, such as a new order or a product update. Use it for store sync and order automation.

## Install

In zerodot, go to **System > Nodes** and install **Shopify**.

Manual: install `@zerodot/shopify` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Shopify (`shopify.api`)

The node uses the Shopify Admin REST API, version `2026-10`.

- **Order**: create, delete, get, get many, update
- **Product**: create, delete, get, get many, update

Set **Authentication** to pick the credential type: **Access Token**, **OAuth2**, or **API Key**.

- **Order Create** needs at least one line item. Other fields: billing and shipping address, discount codes, email, fulfillment status, inventory behaviour, location ID, note, send receipt, send fulfillment receipt, source name, tags, and test. The node sends `test` only when you turn it on.
- **Order Get Many** can filter by dates (created, updated, processed), IDs, since ID, status, financial status, fulfillment status, and attribution app ID. It can limit the returned fields.
- **Location** (in the additional fields of Order Create and the update fields of Order Update) and **Product** (in each line item) are lists that load from the shop: `GET /locations.json` (needs the `read_locations` scope) and `GET /products.json`. You can still type an ID or an expression.
- **Order Update** changes the email, location ID, note, shipping address, source name, and tags.
- **Product Create** and **Update** set the title, body HTML, handle, images, options, product type, published time, published scope, tags, template suffix, and vendor. Each product option has a name and values with commas between.
- **Product Get Many** can filter by collection ID, handle, IDs, product type, published status, title, vendor, dates, and presentment currencies.
- A list can return all items (at most 5000) or a limit (1 to 250). The node follows the `Link` header of Shopify to read the next pages.
- **Delete** gives `{ "success": true }`.

Shopify marks the REST product endpoints as legacy. Public apps (OAuth2) may need GraphQL instead. Tokens of custom apps work.

When Shopify gives an error, the node fails with the text of Shopify. A rate limit (HTTP 429) gives the time to wait from `Retry-After` when Shopify sends it.

### Shopify Trigger (`trigger.shopify`)

Starts a run on a Shopify webhook. Pick **Authentication** and **Trigger On**. The trigger knows all 59 topics, for example `orders/create`, `orders/paid`, `products/update`, `customers/create`, `refunds/create`, `themes/publish`, and `app/uninstalled`.

When the workflow is published, the trigger makes the webhook at Shopify (`POST /webhooks.json`). A webhook with the same topic and address is used again. When the workflow stops, the trigger removes it. The address of the trigger must be reachable from the internet.

Each request must have the headers `X-Shopify-Topic`, `X-Shopify-Hmac-Sha256`, `X-Shopify-Shop-Domain`, and `X-Shopify-Api-Version`. The trigger checks `X-Shopify-Hmac-Sha256`: the base64 HMAC-SHA256 of the raw body, with the secret of the credential. A request with a wrong signature gets status 401. A signed request for another topic is ignored. The output is the JSON body of the webhook.

The secret is `appSecretKey` for **Access Token**, `sharedSecret` for **API Key**, and `clientSecret` for **OAuth2**. Without a secret, the trigger refuses all requests.

## Credentials

- **Shopify access token** (`shopify.accessToken`): `shopSubdomain`, `accessToken` of a custom app, and `appSecretKey`. The subdomain is the part before `.myshopify.com`.
- **Shopify API key** (`shopify.apiKey`): `apiKey`, `password`, `shopSubdomain`, and `sharedSecret` (for the trigger). The node sends them as Basic authentication.
- **Shopify OAuth2** (`shopify.oauth2`): `shopSubdomain`, `clientId` (Shopify calls it API key), and `clientSecret` (Shopify calls it API secret key). Connect the credential to sign in. The default scopes are `write_orders read_orders write_products read_products`. Use the **Scope** field to change them.

The **Test** button reads one product (`GET /products.json?limit=1`). The credential needs the `read_products` scope.

## License

AGPL-3.0-only
