# @zerodot/sql

Run parameterized SQL queries against Postgres or MySQL databases from a single generic SQL node.

## Credential

Use the **SQL connection** credential (`sql.connection`) and choose a driver:

- `postgres`
- `mysql`

Provide either explicit connection fields (`host`, `port`, `database`, `user`, `password`, SSL options) or a `connectionString`.

## Node

### SQL (`sql.query`)

Execute a parameterized SQL query against the selected database.

- **Operation**: Execute Query
- **Query**: SQL to run. Use driver-native placeholders (`$1`, `$2` for Postgres, `?` for MySQL).
- **Query Parameters**: Comma-separated values/expressions bound to placeholders.
- **Timeout**: Request timeout in milliseconds.

The node returns query rows. Statements that do not return rows return a result header such as `affectedRows` or `success: true`.

## Safety

- Queries are executed with parameter binding; do not interpolate untrusted values into SQL text.
- Use driver-native placeholders and pass values through **Query Parameters**.
