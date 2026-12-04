# @zerodot/whatsapp

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/whatsapp/whatsapp.svg" alt="WhatsApp logo" width="48" height="48">

Send WhatsApp messages and templates with the WhatsApp Business Cloud API of Meta. Upload, get, and delete media. Send a message and wait for the answer of a person. A trigger starts a run for WhatsApp webhook events.

## Install

In zerodot, go to **System > Nodes** and install **WhatsApp**.

Manual: install `@zerodot/whatsapp` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### WhatsApp Business Cloud (`whatsapp.api`)

- **Message**: Send, Send and Wait for Response, Send Template
- **Media**: Upload, Get URL, Delete

The **Get URL** operation gets the URL and the details of a media ID. It does not download the file.

### Behavior notes

- **Sender.** **Sender Phone Number (or ID)** is the ID of the phone number of the business account. Send operations and media Upload need it. The editor lists the phone numbers of the credential's business account. You can also type the ID. The list needs the **Business Account ID** of the credential.
- **Recipient.** **Recipient's Phone Number** needs the country code. The node removes the characters `+`, `-`, `(`, and `)`. Spaces stay.
- **API version.** **API Version** is `v23.0` by default. It must have the form `vNN.N`. The trigger's app calls always use `v19.0`.
- **Send types.** Set **Message Type** to one of these:
  - **Text**: **Text Body** is required. The field description says it can be at most 4096 characters. The node does not check the length. **Preview URL** is sent as `preview_url`.
  - **Location**: **Latitude** (-90 to 90) and **Longitude** (-180 to 180) are required. **Name** and **Address** are optional.
  - **Contacts**: **Name** with **Formatted Name** is required. Other fields are optional: birthday, addresses, emails, organization, phones, and URLs.
  - **Audio**, **Document**, **Image**, and **Video**: the file comes from one of the sources below.
- **File source.** **Take File From** sets where the file of a media message comes from:
  - **Link**: **Link** is the URL of the file. WhatsApp downloads it.
  - **WhatsApp Media**: **ID** is the ID of a file that you uploaded before. A document also needs **Filename**.
  - **Binary Data**: the node uploads the binary data of the input, and then sends the message with the new ID. **Property Name** is the binary property of the input. It is `data` by default. For a document, the name of the binary file is used, unless **Filename** in the additional fields is set.
  - **Caption** is an optional text for image, video, and document messages.
- **Templates.** **Template** is `name|language`, for example `hello_world|en_US`. You can pick a template from the list, or type it. Components are optional and have three types:
  - **Body** and **Header** parameters: text, currency, date and time, or an image link.
  - **Button** parameters: the sub type is `quick_reply` or `url`. The index is from 0 to 2. A button has one parameter of type `payload` (the default) or `text`.
  - A currency amount is in normal units. The node sends it times 1000.
- **Send and Wait for Response.** The node sends a text message that has the links for the answer, and then the run pauses. The run waits until a person answers or the wait time ends. The message is the **Message** text, then each link as a bold label and an italic URL. WhatsApp has no link buttons in a text message, so the links are text.
  - **Response Type** is one of these:
    - **Approval**: one approve link. With **Approval Type** set to **Double**, there is also a decline link. The default labels are `✓ Approve` and `✗ Decline`.
    - **Free Text**: a form with one text field. The answer is returned as `text`.
    - **Custom Form**: a form with the fields that you set. Each field has a label, a type, a placeholder, a required flag, and options.
  - **Message Button Label** is `Respond` by default. This is the link label for a free text or a custom form.
  - **Limit Wait Time Hours** is from 0.01 to 720. The default is 168 (7 days).
  - If nobody answers in time, the output is `{ "data": { "timedOut": true } }`.
  - The options also set the title, the description, and the button label of the answer form.
  - The worker needs `ZERODOT_BASE_URL`. Without it, the node fails.
- **Media operations.**
  - **Upload** sends the binary data of the input to WhatsApp. **Property Name** is the binary property (`data` by default). The file name is **Media File Name**, or the file name of the binary data. Without a name, the run fails.
  - **Get URL** gets the URL and the details of a **Media ID**.
  - **Delete** deletes a **Media ID**.
- **Output.** The node returns the JSON answer of the WhatsApp API. Upload returns the answer with the new `id`.
- **Option lists.** The editor reads the phone numbers and the templates in pages. Phone numbers are sorted by their label. Templates are sorted by name.
- **Errors.** A failed call gives the error text of WhatsApp. An error 500 gives a hint about new test numbers instead. An invalid media ID or URL names the message type. The access token is never in the message.
- **Destructive operations.** **Delete** removes a media file from WhatsApp.
- **Limits.** The field description of **Text Body** gives 4096 characters. The node does not check the length. Latitude and longitude are checked against the ranges above.
- **Timeout.** The **Timeout** setting is in milliseconds. It is 30000 by default and up to 300000.
- **Retries.** None.

## Trigger

### WhatsApp Trigger (`trigger.whatsapp`)

The trigger starts a run for each WhatsApp webhook request that it accepts. The webhook is for the Meta app of the **WhatsApp Trigger API** credential.

- **Trigger On** (`updates`) selects the update types. At least one is needed to activate the trigger. The types are:
  - Account Review Update
  - Account Update
  - Business Capability Update
  - Message Template Quality Update
  - Message Template Status Update
  - Messages
  - Phone Number Name Update
  - Phone Number Quality Update
  - Security
  - Template Category Update
- **Receive Message Status Updates** (`messageStatusUpdates`) selects the message statuses. The default is **All**. The other statuses are Deleted, Delivered, Failed, Read, and Sent.
  - With **All**, every event is kept.
  - With an empty list, the events that have statuses are dropped.
  - Without **All**, the events of the selected statuses are kept. Events without statuses are also kept.
- **Input.** Each accepted request starts one run. The input is the list of its events. Each event is the `value` of one change, with its `field` name.
- **Verification.** Meta calls the webhook with a `hub.challenge` request. The node answers it when the verify token is the ID of the trigger node. Each POST request must have a valid `X-Hub-Signature-256` signature. The node checks it with the App secret. A request with a wrong signature is refused. A request for another object is ignored.
- **First run.** When the trigger is activated, the node subscribes the Meta app to the selected updates, at the webhook URL of the trigger.
  - If the same URL already has the subscription with the same updates, nothing changes.
  - If another URL already has the subscription of the app, activation fails. Remove the other subscription first.
- **Deactivation.** The node removes the subscription of the app only when its URL is the URL of this trigger.
- **Test.** Send a WhatsApp message to the business number.

## Credentials

### WhatsApp API (`whatsapp.api`)

- **Access Token** (`accessToken`): a permanent System User token. The test token on the API Setup page ends after 24 hours. This value is secret.
- **Business Account ID** (`businessAccountId`): the ID of the WhatsApp Business Account. You find it on the API Setup page of the Meta app. This value is not secret.

The token is sent as a Bearer token in the `Authorization` header. The node calls `graph.facebook.com`. The package does not set token scopes.

The credential is tested with `GET /{businessAccountId}?fields=id,name`.

Setup:

1. Create an app of type Business at [developers.facebook.com/apps](https://developers.facebook.com/apps). Add the **WhatsApp** product.
2. Open **WhatsApp > API Setup**. Copy the **WhatsApp Business Account ID**.
3. Create a permanent System User token for the business. The test token on the API Setup page expires after 24 hours.
4. In zerodot, create a **WhatsApp API** credential. Enter the access token and the business account ID.

### WhatsApp Trigger API (`whatsapp.trigger`)

- **App ID** (`appId`): the ID of the Meta app. This value is not secret.
- **App Secret** (`appSecret`): the secret of the Meta app. The trigger uses it to check the signature of each webhook request. This value is secret.

The credential is tested by requesting an app access token.

Setup:

1. In the Meta app, open **App Settings > Basic**.
2. Copy the **App ID** and the **App secret**.
3. In zerodot, create a **WhatsApp Trigger API** credential. Enter both values.

## License

AGPL-3.0-only
