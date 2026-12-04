# @zerodot/penpot

Penpot node package for zerodot.

## Credential

Create a **Penpot API** credential with:

- **Base URL**: Your Penpot instance URL, for example `https://design.penpot.app`
- **Access Token**: A Penpot personal access token

## Operations

- **Profile**: Get Profile
- **Team**: List Teams
- **Project**: List Projects
- **File**: List Project Files, Get File Info, Create File, Rename File, Delete File

## Notes

- This node uses Penpot's internal RPC-style API (`POST /api/rpc/command/<name>`). The API is not a stable public REST API and may change between Penpot versions.
- File operations use `get-file-info` for file details. The `get-file` command can return large payloads and is intentionally not exposed in v1.
- The access token is sent as `Authorization: Token <access-token>` and is never included in error messages.
