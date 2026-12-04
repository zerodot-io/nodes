# @zerodot/paypal

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/paypal/paypal.svg" alt="PayPal logo" width="48" height="48">

Create, get, and capture orders. Create, send, get, and list invoices. Create payout batches and get payout batches and items. The node calls the PayPal REST API with your app credentials. The node has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **PayPal**.

Manual: install `@zerodot/paypal` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### PayPal (`paypal.api`)

- **Order**: create, get, capture
- **Invoice**: create draft, send, get, list
- **Payout**: create batch, get batch, get item

**ID.** Get and capture an order with **ID** set to the order ID. Send and get an invoice with its invoice ID. Get a payout batch or a payout item with its ID. An ID may contain only letters, numbers, `_`, and `-`, up to 255 characters. Any other value stops the run.

**Create order.** Set **Purchase Units** to a JSON array. Example:

```json
[{ "amount": { "currency_code": "USD", "value": "10.00" } }]
```

**Intent** is `CAPTURE` (default) or `AUTHORIZE`. **Capture** captures an order that the buyer has approved. The node has no authorize operation, so for an `AUTHORIZE` order you must authorize and capture the payment outside this node.

**Create draft invoice.** Set **Invoice** to a JSON object. The object is sent as the body of the PayPal invoice create call.

**Send invoice.** The node sends the invoice to its recipient. The request always sets `send_to_recipient` to true.

**List invoices.** Use **Page** (starts at 1), **Page Size** (1 to 100), and **Total Required** (include the total count). The node returns one page. It does not page through all results.

**Create payout batch.** Set two JSON fields:
- **Sender Batch Header**: a JSON object. Example: `{"sender_batch_id":"batch-1","email_subject":"You have a payout"}`.
- **Items**: a JSON array. Example: `[{"recipient_type":"EMAIL","amount":{"value":"10.00","currency":"USD"},"receiver":"payee@example.com","sender_item_id":"item-1"}]`.

A payout batch sends money. The node does not check the content of the JSON.

**Output.** The node returns the JSON answer of PayPal. If the answer is not an object, the output is `{ "value": ... }`. If PayPal sends no body, the output is `{}`.

**Idempotency.** Create order, capture, create draft, send, and create batch send a `PayPal-Request-Id` header. The node makes one random UUID for each call. The retry after a 401 answer sends the same UUID. A run that you repeat is a new call with a new UUID.

**Tokens.** The node gets an access token with the client credentials grant. It keeps the token in memory until 60 seconds before it expires. If PayPal answers 401, the node gets a new token and sends the request once more.

**Limits and retries.** Each call has a timeout (**timeoutMs**, 30000 by default, up to 300000). The node does not retry other errors. PayPal errors show the HTTP status, the PayPal name, the message, and the debug ID. The error text never includes the client secret or the token.

## Credentials

- **PayPal app** (`paypal.app`).
  - **Client ID** (`clientId`): the client ID of your app in the PayPal Developer Dashboard. Not secret.
  - **Client Secret** (`clientSecret`): the secret of your app. Secret.
  - **Environment** (`environment`): `Sandbox` (default) or `Live`. Sandbox uses `https://api-m.sandbox.paypal.com`. Live uses `https://api-m.paypal.com`.

  The node uses the client credentials grant. The credential has no scope field. The credential test gets an access token.

  Setup:
  1. Sign in to the PayPal Developer Dashboard.
  2. Create an app. Use the sandbox for tests and the live environment for real payments.
  3. Copy the client ID and the secret of the app.
  4. In zerodot, open the PayPal app credential. Enter the client ID and the client secret.
  5. Choose the environment that matches the app.
  6. Run the credential test.

## License

AGPL-3.0-only
