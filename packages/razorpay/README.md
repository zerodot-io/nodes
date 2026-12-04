# @zerodot/razorpay

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/razorpay/razorpay.svg" alt="Razorpay logo" width="48" height="48">

Manage payments, orders, refunds, customers, and invoices in Razorpay. Capture and read payments, create and read orders, create and read refunds, create and read customers, and create, issue, cancel, and read invoices. Connect with a Razorpay API key ID and key secret.

## Install

In zerodot, go to **System > Nodes** and install **Razorpay**.

Manual: install `@zerodot/razorpay` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Razorpay (`razorpay.api`)

- **Payment**: capture, get, get many
- **Order**: create, get, get many
- **Refund**: create, get, get many
- **Customer**: create, get, get many
- **Invoice**: create, get, get many, issue, cancel

**API.** The node calls the Razorpay API at `https://api.razorpay.com/v1`.

**Amounts.** Amounts are whole numbers in the smallest currency unit, for example paise for INR. Currency is a three-letter ISO code, for example `INR`.

**IDs.** Get, issue, cancel, capture, and refund operations need the ID of the record: Payment ID, Order ID, Refund ID, Customer ID, or Invoice ID. The node puts the ID in the URL path. It encodes the ID, so a `/` in an ID does not change the path.

**Payment.** **Capture** needs Payment ID, Amount, and Currency. **Get** needs Payment ID. **Get Many** lists payments. It also takes **From** and **To**, Unix timestamps in seconds for the start and end of the range.

**Order.** **Create** needs Amount and Currency. Receipt and Notes are optional. **Get** needs Order ID.

**Refund.** **Create** needs Payment ID. Amount, Speed (Normal or Optimum), Receipt, and Notes are optional. If Amount is empty, the request has no amount. **Get** needs Refund ID.

**Customer.** **Create** needs Name, Contact, and Email. Fail If Existing and Notes are optional. When Fail If Existing is set, the node sends `1` or `0`. **Get** needs Customer ID.

**Invoice.** **Create** needs at least one line item. Each line item has a Name, an Amount in the smallest currency unit, a Quantity (1 by default), and an optional Description. Either give a Customer ID, or give Customer Name and Customer Email. Customer Contact is optional. With a Customer ID, the request sends `customer_id`. Otherwise it sends a customer object. Currency is optional. The invoice type is always `invoice`.

**Issue and cancel.** **Issue** and **Cancel** send a POST request for the invoice ID. The node does not ask for confirmation. Cancel stops the invoice in Razorpay.

**Get Many.** Count (1 to 100) and Skip set the page. The node does not page for you. To read more records, run the node again with a higher Skip.

**Output.** The node sends the JSON answer of Razorpay on the `out` port as `data`. An empty answer gives `{ "success": true }`. If the answer is a JSON array, the node wraps it as `{ "value": [...] }`.

**Binary data.** The node does not read or write binary data.

**Limits and retries.** A request stops after the Timeout, 30 seconds by default and at most 300 seconds. The node does not retry. A 429 error says the rate limit was reached. If Razorpay sends a `Retry-After` header, the error also gives the number of seconds to wait.

## Credentials

- **Razorpay API key** (`razorpay.apiKey`):
  - **Key ID** (`keyId`): the API key ID. Not secret.
  - **Key Secret** (`keySecret`): the API key secret. Secret.

The node sends the key ID and key secret as HTTP Basic authentication. The node sends no scopes. The key must have access to the resources you use. A 401 error means Razorpay did not accept the key. A 403 error means the key may lack access.

The credential test lists one payment (`GET /payments` with a count of 1).

Setup steps:

1. In the Razorpay Dashboard, go to **Settings > API Keys**.
2. Open an API key, or create one. Copy the Key ID and the Key Secret.
3. In zerodot, create a **Razorpay API key** credential. Enter the Key ID and the Key Secret.
4. Test the credential.

## License

AGPL-3.0-only
