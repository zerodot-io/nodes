# @zerodot/mssql

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mssql/mssql.svg" alt="MSSQL logo" width="48" height="48">

Run SQL queries on a Microsoft SQL Server database.

## Install

In zerodot, go to **System > Nodes** and install **MSSQL**.

Manual: install `@zerodot/mssql` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### MSSQL (`mssql.database`)

- Execute a SQL query, with query parameters

**Expressions in Query.** The **Query** field of **Execute SQL** can use `{{ }}` expressions. An expression is not written into the SQL text. Its value is bound as a parameter, so an input value cannot change the SQL. An array gives one parameter for each element, and an empty array gives `NULL`. Each expression becomes an `@pN` parameter, numbered after the **Query Parameters**. Square brackets count as quotes.

- An expression cannot be inside quotes or a name, for example `'{{ $json.name }}'`. The run fails. Join the text in SQL instead.
- An expression is a value. It cannot be a table name, a column name, or a keyword such as `DESC`.
- Expressions in comments are ignored.
- One exception: when the whole **Query** is one expression, such as `{{ $json.sql }}`, its value is run as SQL. Use this only for SQL that you trust.

## Credential

**MSSQL** (`mssql`): `host`, `port`, `database`, `user`, `password`, `encrypt`, `allowUnauthorizedCerts`. The password is secret.

## License

AGPL-3.0-only
