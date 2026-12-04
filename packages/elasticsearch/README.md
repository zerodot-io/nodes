# @zerodot/elasticsearch

Elasticsearch node package for zerodot.

## Credential

Create an **Elasticsearch** credential with:

- **Base URL**: Elasticsearch cluster URL, for example `https://localhost:9200`
- **Authentication Type**: `API Key` or `Basic Auth`
- **API Key**: Required for API key authentication
- **Username** and **Password**: Required for basic authentication

## Operations

- **Document**: Index Document, Get, Search, Update, Delete
- **Index**: Create

## Notes

- Search and index bodies are passed as JSON.
- Get returns `{ found: false, ... }` gracefully when a document is missing.
- Error messages include Elasticsearch error details but never include credentials.
