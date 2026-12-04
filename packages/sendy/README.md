# @zerodot/sendy

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/sendy/sendy.svg" alt="Sendy logo" width="48" height="48">

Subscribe and unsubscribe people, check subscription status, count active subscribers, delete subscribers, and create email campaigns in Sendy. Sendy is self-hosted, so you connect with the base URL of your own installation and its API key.

## Install

In zerodot, go to **System > Nodes** and install **Sendy**.

Manual: install `@zerodot/sendy` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Sendy (`sendy.api`)

- **Subscriber**: subscribe, unsubscribe, status (Subscription Status), activeCount (Active Subscriber Count), delete
- **Campaign**: create

**Subscribe.** Set **Email** and **List ID**. **List ID** is the encrypted list ID from Sendy. Name, Country, IP Address, and Referrer are optional. Set **GDPR** for EU users who sign up in a GDPR-compliant way. Set **Silent** to skip double opt-in and subscribe the person as single opt-in. The node always sends `boolean=true`. Sendy then answers in plain text. The answer is returned as `{ "result": "<text>" }`.

**Unsubscribe.** Set **Email** and **List ID**. The node does not send the API key for this operation.

**Status.** Set **Email** and **List ID**. The answer is the status text from Sendy, for example `Subscribed`, `Unsubscribed`, `Unconfirmed`, `Bounced`, `Soft bounced`, or `Complained`. It is returned as `{ "result": "<text>" }`.

**Active Subscriber Count.** Set **List ID**. The answer is the count as text, returned as `{ "result": "<count>" }`.

**Delete.** Set **Email** and **List ID**. The node deletes the subscriber from that list. The answer is returned as `{ "result": "<text>" }`.

**Campaign create.** Set **From Name**, **From Email**, **Reply To**, **Title**, **Subject**, and **HTML**. **Plain Text** is optional. The node sends the fields as form values, with empty fields left out.
- Draft (**Send Campaign** off): **Brand ID** is required.
- Send (**Send Campaign** on): **List IDs** or **Segment IDs** is required.
- **Exclude List IDs**, **Exclude Segment IDs**, **Query String** (appended to links, for example Google Analytics tags), **Track Opens** and **Track Clicks** (0 to disable, 1 to enable, 2 for anonymous tracking), **Schedule Date/Time**, and **Schedule Timezone** are optional. The schedule fields are sent when set.
- List and segment IDs are comma-separated. List IDs are the encrypted IDs that Sendy shows.

**Plain text answers.** Sendy often answers in plain text. The node treats these answers as success: `true`, `1`, a number, `Subscribed`, `Unsubscribed`, `Unconfirmed`, `Bounced`, `Soft bounced`, `Complained`, and text that starts with `Campaign created` or `Campaign scheduled`. Any other text, and an empty answer, fails the run with the Sendy text. Some Sendy messages, such as `Already subscribed.`, therefore fail the run.

**Output.** JSON answers are returned as they are on the `out` port as `data`. Plain text answers are returned as `{ "result": "<text>" }`. A JSON array is wrapped as `{ "result": [...] }`.

**Errors.** A failed call gives the Sendy message. Hints are added for these messages: an invalid API key (status 401 or "invalid api key"), an invalid list ID or a list that does not exist, an invalid brand ID or a brand that does not exist, and an email address that does not exist.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** Delete removes a subscriber from a list. Unsubscribe ends the subscription of an address to a list. The node does not ask for confirmation.

**Pagination.** The node makes one request per run. It does not page.

**Limits and retries.** A request stops after the Timeout, 30 seconds by default and at most 300 seconds. The node does not retry. A redirect makes the request fail.

## Credentials

- **Sendy API** (`sendy.apiKey`):
  - **Base URL** (`baseUrl`): the URL of your Sendy installation, for example `https://sendy.example.com`. Must start with `http://` or `https://`. Not secret.
  - **API Key** (`apiKey`): the API key from your Sendy Settings page. Secret.

The node sends the API key as the form field `api_key`. It does not send it for Unsubscribe. The credential test calls `/api/brands/get-brands.php`.

Setup steps:

1. Open your Sendy installation and go to **Settings**.
2. Copy the API key.
3. In zerodot, create a **Sendy API** credential. Enter the Base URL of your installation and the API key.
4. Test the credential.

## License

AGPL-3.0-only
