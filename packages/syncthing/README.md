# @zerodot/syncthing

Syncthing node package for zerodot.

## Credential

Create a **Syncthing API key** credential with:

- **Base URL**: Your Syncthing instance URL, for example `https://syncthing.example.com`
- **API Key**: API key from Syncthing GUI under **Actions > Settings > General**

## Operations

- **System**: Get Status
- **Folder**: List, Get, Rescan
- **Device**: List, Get

## Notes

- Syncthing REST API docs: https://docs.syncthing.net/dev/rest.html
- Folder and device IDs are the IDs configured in Syncthing.
- Rescan triggers a folder scan and returns a success response when Syncthing accepts the request.
