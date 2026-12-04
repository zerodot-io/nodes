# @zerodot/clickhouse

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/clickhouse/clickhouse.svg" alt="ClickHouse logo" width="48" height="48">

Run queries and explore databases and tables in ClickHouse. The node sends SQL to the HTTP interface of ClickHouse. It can also list the databases and the tables of a server. Connect with the base URL, username, and password of a ClickHouse user.

## Install

In zerodot, go to **System > Nodes** and install **ClickHouse**.

Manual: install `@zerodot/clickhouse` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### ClickHouse (`clickhouse.api`)

- **Query**: execute
- **Database**: list
- **Table**: list

The node has no trigger.

**Execute a query.** Set **Query** to the SQL to run. The query is required. It can be a `SELECT`, an `INSERT`, a DDL statement, or other ClickHouse SQL. The node sends the text as it is. Only the spaces at both ends are removed. Set **Database** to run the query in that database. The node does not check the query. It runs any statement that the ClickHouse user may run.

**List databases.** The node runs `SHOW DATABASES`. It takes no fields.

**List tables.** The node runs `SHOW TABLES`. Set **Database** to list the tables of one database. The node then runs `SHOW TABLES FROM` with the name in backticks. Backticks and backslashes in the name are escaped. Without a database, the node runs `SHOW TABLES` alone.

**Output.** The node sends every query with the `default_format=JSON` parameter. The output is the JSON object that ClickHouse returns, for example `data` and `rows` for a `SELECT`. If ClickHouse returns no body, for example after a DDL or an `INSERT`, the output is `{ "success": true }`. If the body is not JSON, the output is `{ "value": "<text>" }`. The node does not use binary data.

**Destructive operations.** The node runs any SQL, including `DROP`, `TRUNCATE`, and `DELETE`. Nothing in the node asks for a confirmation.

**Requests and limits.** Each query is one `POST` request. The SQL is the body of the request. The user and password go in the `x-clickhouse-user` and `x-clickhouse-key` headers. A redirect is an error. **Timeout** (`timeoutMs`) is the limit for each request. The default is 30000 ms. The range is 1 to 300000 ms. The node does not retry.

**Errors.** An error names the call and the HTTP status. It adds the first line of the ClickHouse error text. For 401, 403, and 404 it adds a short hint. The error never includes the password.

## Credentials

### ClickHouse HTTP (`clickhouse.http`)

- **Base URL** (`baseUrl`), required. The base URL of the HTTP interface. The default is `http://localhost:8123`. A trailing slash is removed.
- **Username** (`username`), required. The ClickHouse user. The default is `default`.
- **Password** (`password`), secret. The password of the user. Leave it empty for a user without a password.

Testing the credential runs `SELECT 1`.

Setup:

1. Make sure the HTTP interface of the ClickHouse server can be reached from the machine that runs the worker.
2. Choose a user and its password. Give the user access to the databases and tables that the node must use.
3. In zerodot, create a **ClickHouse HTTP** credential. Enter the base URL of the server, the username, and the password.
4. Test the credential.

## License

AGPL-3.0-only
