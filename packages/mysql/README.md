# @zerodot/mysql

<img src="https://raw.githubusercontent.com/zerodot-io/nodes/main/packages/mysql/mysql.svg" alt="MySQL logo" width="48" height="48">

Run SQL queries on a MySQL database, or insert, update, select, and delete rows. Use it to read and write the data of your app in MySQL.

## Install

In zerodot, go to **System > Nodes** and install **MySQL**.

Manual: install `@zerodot/mysql` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### MySQL (`mysql.database`)

- Execute a SQL query, with query parameters
- Select rows from a table, with conditions and sort rules
- Insert rows in a table
- Insert or update rows in a table
- Update rows in a table
- Delete a table or rows (truncate, delete rows, or drop the table)

**Expressions in Query.** The **Query** field of **Execute SQL** can use `{{ }}` expressions. An expression is not written into the SQL text. Its value is bound as a parameter, so an input value cannot change the SQL. An array gives one parameter for each element, and an empty array gives `NULL`. The `?` marks that you write take the **Query Parameters** in order. The driver escapes each value and the node puts it into the statement.

- An expression cannot be inside quotes or a name, for example `'{{ $json.name }}'`. The run fails. Join the text in SQL instead.
- An expression is a value. It cannot be a table name, a column name, or a keyword such as `DESC`.
- Expressions in comments are ignored.
- One exception: when the whole **Query** is one expression, such as `{{ $json.sql }}`, its value is run as SQL. Use this only for SQL that you trust.

## Credential

**MySQL** (`mysql`): `host`, `port`, `database`, `user`, `password`, `ssl`, `allowUnauthorizedCerts`. The password is secret.

## License

AGPL-3.0-only
