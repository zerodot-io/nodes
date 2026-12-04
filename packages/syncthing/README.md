# @zerodot/syncthing

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/syncthing/syncthing.svg" alt="Syncthing logo" width="48" height="48">

Read the system status, the folders, and the devices of a Syncthing instance, and start a folder rescan. The node calls the [Syncthing REST API](https://docs.syncthing.net/dev/rest.html) of your instance. It has no trigger.

## Install

In zerodot, go to **System > Nodes** and install **Syncthing**.

Manual: install `@zerodot/syncthing` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Syncthing (`syncthing.api`)

- **System**: Get Status
- **Folder**: List, Get, Rescan
- **Device**: List, Get

**Folder and device IDs.** **Folder** Get and Rescan need **Folder ID** (`folderId`). **Device** Get needs **Device ID** (`deviceId`). Use the IDs that are set in Syncthing. The node puts the ID in the URL, so a slash in an ID is encoded.

**Get Status.** Returns the system status of the instance, as Syncthing sends it.

**List.** Folder List returns the folders from the configuration. Device List returns the devices from the configuration. The output is the list under `value`.

**Get.** Returns one folder or one device as a JSON object.

**Rescan.** Starts a scan of the folder with **Folder ID**. It sends a POST request to `/rest/db/scan`.

**Output.** The node returns the JSON object of Syncthing in `data`. A list is under `value`. When Syncthing sends no body, the output is `{ "success": true }`.

**Base URL.** A path in the **Base URL** is kept. For example, `https://host/syncthing` calls `https://host/syncthing/rest/...`. A final `/rest` part, and any `?` or `#` part, is removed.

**Errors.** When Syncthing returns an error, the run fails. The message has the status code and the error from Syncthing. For status 401, 403, 404, and 429, the message also has a short hint.

**Limits.** Each call stops after **Timeout** (`timeoutMs`, default 30000 ms, maximum 300000 ms). The node does not retry.

**Binary data.** The node does not read or write binary data.

**Destructive operations.** The node only reads, except Rescan. A rescan starts a scan of the folder. The node does not change the configuration.

## Credentials

### Syncthing API key (`syncthing.credential`)

- **Base URL** (`baseUrl`): the URL of your Syncthing instance, for example `https://syncthing.example.com`. This field is not secret.
- **API Key** (`apiKey`): the API key of the instance. This field is secret.

The node sends the key in the `X-API-Key` header. The credential test calls `/rest/system/status`.

Setup:

1. Open the Syncthing web GUI of your instance.
2. Go to **Actions > Settings** and copy the API key.
3. In zerodot, create a **Syncthing API key** credential.
4. Paste the instance URL into **Base URL** and the key into **API Key**.
5. Save the credential. zerodot runs the test.

## License

AGPL-3.0-only
