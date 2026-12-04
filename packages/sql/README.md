# @zerodot/sql

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/sql/sql.svg" alt="SQL logo" width="48" height="48">

Run parameterized SQL queries against Postgres or MySQL databases with one node. The query runs once for each input item. The node gives the rows back as items. Connect with a SQL connection credential that has a driver, a host or connection string, and the login.

## Install

In zerodot, go to **System > Nodes** and install **SQL**.

Manual: install `@zerodot/sql` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### SQL (`sql.query`)

- **Operation**: Execute Query (`executeQuery`). This is the only operation.

**Query.** Write the SQL text. Use the placeholders of your driver for values: `$1`, `$2`, and so on for Postgres, and `?` for MySQL. Example for Postgres: `SELECT id, name FROM users WHERE id = $1`.

**Query Parameters.** Write the values for the placeholders, in order, with commas between them. Plain text is split at each comma, spaces around a value are removed, empty entries are dropped, and each value is sent as text. For example, `42,active` gives `"42"` and `"active"`. You can also use expressions, such as `{{ $json.id }},{{ $json.status }}`. Each expression gives one value. An expression that returns an array gives one value for each element. When the field has an expression, only the values of the expressions are used, and the text outside `{{ }}` is ignored. A value from an expression keeps its type: a number, a boolean, or `null` stays as it is. A date becomes an ISO string. Other objects become JSON text.

**Items.** The node runs the query once for each input item. The expressions in **Query Parameters** and in **Query** see that item as `$json` and `$item`, and its position as `$index`. The rows of all items go into one output list. The rows do not say which item they came from. If the input has no items, the node gives an empty list and runs no query.

**Expressions in Query.** The **Query** field can also use `{{ }}` expressions. An expression is not written into the SQL text. Its value is bound as a parameter, in the place of the expression. So an input value cannot change the SQL. There is one exception. When the whole **Query** is one expression, such as `{{ $json.sql }}`, its value is run as SQL. Use this only for SQL that you trust.

- Postgres: the values of the expressions are numbered after the **Query Parameters**. If you give two Query Parameters, the first expression in **Query** is `$3`. You write the expression, and the node sets the number.
- MySQL: each expression becomes a value at its own place. The `?` marks that you write take the Query Parameters in order. The driver escapes each value and the node puts it into the statement.
- An array gives one placeholder for each element, for example `IN ({{ $json.ids }})`. An empty array gives `NULL`.
- An expression cannot be inside quotes or dollar quotes, for example `'{{ $json.name }}'`. The run fails. For a pattern, join the text in SQL, for example `name LIKE CONCAT('%', {{ $json.name }}, '%')`.
- An expression cannot be a table name, a column name, or a keyword such as `DESC`. It is a value. In `ORDER BY` a text value does not sort by that column.
- An expression cannot follow a type word, as in `INTERVAL {{ $json.span }}`. For Postgres, use a cast such as `{{ $json.span }}::interval`. Postgres can also need a cast to find the type of a value, for example `{{ $json.count }}::int`.
- For Postgres, a query with parameters can hold only one statement.
- Expressions in comments are ignored.

**Output.** Each row is one item with its columns as keys. For Postgres, a query that returns no rows gives an empty list. For MySQL, a statement that returns no rows gives one object with the result header, such as `affectedRows` and `insertId`. For Postgres, if the query returns several result sets, the rows of all sets are put into one list.

**Driver notes.**
- Postgres: the node sends the query with `unsafe` and the parameters. JSON and JSONB columns come back as parsed values. `date` columns are returned as text.
- MySQL: big numbers and dates come back as strings.

**Errors.** When a query fails, the run fails with the message of the driver. When the input has more than one item, the message ends with the item number, starting at 0, for example `(item 2)`.

**Timeout.** **Timeout (ms)** (`timeoutMs`) covers the connection and the run of the queries. The default is 30000 ms, and the maximum is 300000 ms. When the time is up, the connection is closed.

**Destructive operations.** The node runs any statement that you write, including changes and schema changes. It does not ask for a confirmation and does not check the statement. Do not use untrusted text as the whole **Query**.

**Binary data.** The node does not read or write binary data.

## Credentials

- **SQL connection** (`sql.connection`):
  - **Driver** (`driver`): `postgres` or `mysql`. Required.
  - **Connection String** (`connectionString`): a connection string. This field is secret. When it is set, the node uses it, and the **SSL** and **Ignore SSL Issues** fields still apply.
  - **Host** (`host`): the host name. Required when **Connection String** is empty.
  - **Port** (`port`): digits only. The default is 5432 for Postgres and 3306 for MySQL.
  - **Database** (`database`): the database name. For Postgres, the default is `postgres`.
  - **User** (`user`): the login name. For Postgres, the default is `postgres`.
  - **Password** (`password`): the password. This field is secret.
  - **SSL** (`ssl`): `disable` (the default) or `require`. With `require`, the node uses TLS and checks the server certificate.
  - **Ignore SSL Issues** (`allowUnauthorizedCerts`): `true` or `false`. When it is `true`, the node uses TLS without checking the server certificate. This is used even when **SSL** is `disable`. Use it only when you trust the network.

The secret fields are **Password** and **Connection String**.

Set up the database user with the rights that your queries need. The node does not limit the statements.

Setup steps:

1. In zerodot, create a **SQL connection** credential.
2. Choose the **Driver**, `postgres` or `mysql`.
3. Either set **Connection String**, or set **Host**, **Port**, **Database**, **User**, and **Password**.
4. Set **SSL** if the database needs TLS.
5. Save the credential. zerodot runs `select 1` for Postgres, and `SELECT 1` for MySQL, to test it.

## License

AGPL-3.0-only
