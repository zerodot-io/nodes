# @zerodot/mssql

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mssql/mssql.svg" alt="MSSQL logo" width="48" height="48">

Run SQL queries on a Microsoft SQL Server database.

## Install

In zerodot, go to **System > Nodes** and install **MSSQL**.

Manual: install `@zerodot/mssql` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### MSSQL (`mssql.database`)

- Execute a SQL query, with query parameters

## Credential

**MSSQL** (`mssql`): `host`, `port`, `database`, `user`, `password`, `encrypt`, `allowUnauthorizedCerts`. The password is secret.

## License

AGPL-3.0-only
