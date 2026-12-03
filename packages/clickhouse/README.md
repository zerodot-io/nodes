# @zerodot/clickhouse

ClickHouse node package for zerodot.

## Credential

Create a **ClickHouse HTTP** credential with:

- **Base URL**: ClickHouse HTTP interface URL, for example `http://localhost:8123`
- **Username**: ClickHouse user, default `default`
- **Password**: ClickHouse password, or leave empty for users without a password

## Operations

- **Query**: Execute a SQL query (SELECT, INSERT, DDL, and other ClickHouse SQL)
- **Database**: List databases
- **Table**: List tables, optionally filtered by database

## Notes

- Queries are sent over the ClickHouse HTTP interface as `POST` requests.
- Responses are requested with `default_format=JSON`, so query results include `data`, `meta`, and statistics when ClickHouse returns JSON.
- For commands with no response body, the node returns `{ "success": true }`.
