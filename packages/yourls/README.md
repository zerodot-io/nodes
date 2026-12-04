# @zerodot/yourls

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/yourls/yourls.svg" alt="YOURLS logo" width="48" height="48">

Shorten URLs, expand short links, and read link or database statistics in a self-hosted YOURLS instance. Connect with the base URL and the API signature of your instance.

## Install

In zerodot, go to **System > Nodes** and install **YOURLS**.

Manual: install `@zerodot/yourls` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### YOURLS (`yourls.api`)

- **URL**: shorten, expand, get stats
- **Database**: get stats

**Shorten.** Set **URL** to the long URL. This field is required. **Keyword** sets a custom keyword. If it is empty, the node does not send it. **Title** sets a title for the link. If it is empty, the node does not send it.

**Expand.** Set **Short URL** to a short URL or a keyword. The output includes the long URL, for example in the `longurl` field.

**Get Stats (URL).** Set **Short URL** to a short URL or a keyword. The output includes a `link` object with the statistics of the link.

**Get Stats (Database).** Has no fields. The output includes a `db_stats` object with the totals of the database.

**Output.** The output is the JSON answer of YOURLS. If YOURLS sends no body, the output is `{ "success": true }`.

**Requests.** The node sends a form POST to `yourls-api.php` on the base URL of the credential. The signature is in the form body, and the node asks for JSON. Each run makes one request. There is no pagination.

**Errors.** The run fails if YOURLS returns an HTTP error status, a body with `status` set to `fail`, or a body with a `statusCode` or `errorCode` of 400 or more. The message has the text from YOURLS. A redirect also fails the run.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** None. The node does not delete links.

**Limits.** The node does not retry. The **Timeout** field sets the time limit for the request. It is 30 seconds by default and can be up to 300 seconds.

## Credentials

### YOURLS API (`yourls.api`)

- **Base URL** (`baseUrl`): the address of your YOURLS instance, for example `https://sho.rt`. It must start with `http://` or `https://`. A trailing slash is removed. This field is not secret.
- **Signature** (`signature`, secret): the API signature token from the admin Tools page of your YOURLS instance.

The credential has no scope settings. The signature gives access to the API.

Setup:

1. Sign in to the admin area of your YOURLS instance. Open the Tools page.
2. Copy the API signature token.
3. In zerodot, create a **YOURLS API** credential. Enter the base URL of your instance in **Base URL**.
4. Paste the signature token into **Signature**.
5. Save the credential. The credential test calls the database statistics action.

## License

AGPL-3.0-only
