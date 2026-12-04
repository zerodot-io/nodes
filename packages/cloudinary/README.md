# @zerodot/cloudinary

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/cloudinary/cloudinary.svg" alt="Cloudinary logo" width="48" height="48">

Upload, get, list, and destroy assets in Cloudinary. The node calls the Cloudinary API with your cloud name, API key, and API secret. It works with images, videos, raw files, and auto-detected uploads.

## Install

In zerodot, go to **System > Nodes** and install **Cloudinary**.

Manual: install `@zerodot/cloudinary` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Cloudinary (`cloudinary.asset`)

- **Asset**: upload, get, list, destroy

**Shared fields.** **Resource Type** is `image`, `video`, `raw`, or `auto`. `image` is the default. **Delivery Type** is `upload` (the default), `private`, `authenticated`, `fetch`, `facebook`, `twitter`, `gravatar`, `youtube`, or `vimeo`. **Timeout** (`timeoutMs`) is 30000 milliseconds by default. The maximum is 300000.

**Upload.** Set one of **File**, **File URL**, or **File Base64**. **File** takes a remote URL or a base64 data URI. **File URL** takes a remote URL. **File Base64** takes a base64 data URI, such as `data:image/png;base64,...`. The node sends the value as the file. If more than one is set, **File** is used first, then **File URL**. **Public ID** is optional. Leave it empty to let Cloudinary make one. **Folder** and **Tags** are optional. Tags are comma-separated. **Overwrite** (off by default) replaces an asset with the same public ID. When it is off, the node does not send the field. The delivery type is sent as the `type` of the upload. `auto` works only for upload.

**Get.** Set **Public ID**. The node reads the asset at `/resources/{resource type}/{delivery type}/{public ID}`. The public ID is URL-encoded as one path segment. A slash or a space in it is encoded too, for example `folder/my image`.

**List.** The node reads the assets of the chosen resource type and delivery type. **Prefix** limits the result to public IDs that start with the text, for example `folder/`. **Max Results** sets the number of items. It is 10 by default, and it can be 1 to 500. **Next Cursor** continues an earlier list. Copy the `next_cursor` value of the answer into it to get the next page.

**Destroy.** Set **Public ID**. The node deletes the asset. The node does not ask for confirmation. **Invalidate** (off by default) also removes the CDN copies of the asset.

**Output.** The output is the JSON answer of Cloudinary. For a list, the answer holds the assets. If Cloudinary sends no body, the output is `{ "success": true }`. The node does not return binary data.

## Behavior notes

- **Required fields.** Upload needs one of File, File URL, or File Base64. Get and Destroy need Public ID. Get, List, and Destroy do not accept the `auto` resource type.
- **Binary data.** The node has no binary input or output. A file is sent as a URL or a base64 data URI in text form.
- **Destructive operations.** Destroy deletes the asset. There is no undo in the node.
- **Retries.** When Cloudinary answers with HTTP 420 or 429, the node waits and tries again up to 3 times. It waits the number of seconds in the `Retry-After` header, or 1 second when the header is missing. If the wait is more than 60 seconds, the node does not retry. Other errors end the run.
- **Errors.** An error names the action, the HTTP status, and Cloudinary's message. It adds a short hint for statuses 400, 401, 403, 404, 420, and 429. The API secret never appears in an error.
- **Redirects.** The node does not follow redirects.
- **Pagination.** List returns one page. Use the cursor from the answer to read the next page.

## Credentials

### Cloudinary API (`cloudinary.api`)

- **Cloud Name** (`cloudName`): Your Cloudinary cloud name. Not secret.
- **API Key** (`apiKey`): Your Cloudinary API key. Not secret.
- **API Secret** (`apiSecret`): Your Cloudinary API secret. Secret.

The credential has no scope setting. The node uses the API key and secret as HTTP Basic authentication.

The credential test sends one request to list one image.

Setup:

1. Open your Cloudinary account and find the cloud name, the API key, and the API secret.
2. In zerodot, create a **Cloudinary API** credential.
3. Enter the cloud name, the API key, and the API secret. Save the credential.

## License

AGPL-3.0-only
