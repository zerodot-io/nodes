# WhatsApp

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/whatsapp/whatsapp.svg" alt="WhatsApp logo" width="48" height="48">

Send WhatsApp messages with the **WhatsApp Business Cloud API** of Meta. Upload and manage media. Wait for an answer from a person. Start a workflow on WhatsApp webhook events.

The node speaks to the Graph API (`graph.facebook.com`). The version is a field of the node. The default is `v23.0`.

## Setup

1. Create an app at [developers.facebook.com/apps](https://developers.facebook.com/apps), of type Business. Add the **WhatsApp** product.
2. Open **WhatsApp > API Setup**. Copy the **Phone number ID** and the **WhatsApp Business Account ID**.
3. Make a permanent access token with a System User of the business. The token on the API Setup page ends in 24 hours.
4. Make the credential **WhatsApp API** with the access token and the Business Account ID.

For the trigger, make the credential **WhatsApp Trigger API** with the **App ID** and the **App secret** (App Settings > Basic).

## Message

| Operation                  | What it does                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| Send                       | Sends a text, audio, document, image, video, location, or contacts message                      |
| Send and Wait for Response | Sends a text message with links. The workflow stops until the user answers, or the time is over |
| Send Template              | Sends a template that Meta approved, with body, header, and button parameters                   |
- The phone number of the recipient needs the country code. The characters `+ - ( )` are removed.
- Give the **Sender Phone Number ID** (`phoneNumberId`) of the business account.
- A template is `name|language`, for example `hello_world|en_US`.
- A file can come from a **Link**, a **WhatsApp Media** ID, or the **Binary Data** of the input. WhatsApp downloads a link by itself. Binary data is uploaded first, and then sent.
- Send and Wait has an approval (one or two links), a free text answer, or a custom form.

## Media

| Operation | What it does                                            |
| --------- | ------------------------------------------------------- |
| Upload    | Uploads the binary data of the input and returns its ID |
| Download  | Returns the URL and the details of a media ID           |
| Delete    | Deletes a media ID                                      |

## Trigger

The WhatsApp Trigger subscribes your Meta app to the events that you select, and starts the workflow for each event.

- Events: Account Review Update, Account Update, Business Capability Update, Message Template Quality Update, Message Template Status Update, Messages, Phone Number Name Update, Phone Number Quality Update, Security, and Template Category Update.
- Option **Receive Message Status Updates**: select which statuses (`sent`, `delivered`, `read`, `failed`, `deleted`) start the workflow.
- Meta allows one webhook subscription for each app. A second trigger on the same app replaces the first.
- The trigger answers the `hub.challenge` check of Meta. The verify token is the ID of the trigger node.
- Each event has an `X-Hub-Signature-256` signature. The trigger checks it with the App secret.
- Each item has the `value` of one change, and its `field`.

## Development

```sh
pnpm test
pnpm build
```
