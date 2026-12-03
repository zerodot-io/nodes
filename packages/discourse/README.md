# @zerodot/discourse

Discourse node package for zerodot.

## Credential

Create a **Discourse API key** credential with:

- **Base URL**: Your Discourse site URL, for example `https://forum.example.com`
- **API Key**: An API key from Discourse **Admin > API > Keys**
- **API Username**: The Discourse username that owns the API key, or `system`

## Operations

- **Topic**: Create, Get, List Latest
- **Post**: Create
- **User**: Get

## Notes

- Discourse REST API docs: `https://docs.discourse.org/`
- Topic creation and replies both use Discourse posts; replies require a topic ID.
- The credential base URL should point to your Discourse instance root.
