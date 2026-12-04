# @zerodot/email

Send email through an SMTP server, and start a workflow when a new email arrives in an IMAP mailbox. Use it for notifications and reports, or to react to incoming mail.

## Install

In zerodot, go to **System > Nodes** and install **Email**.

Manual: install `@zerodot/email` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Send Email (`email.send`)

Sends one email over SMTP. It can send text, HTML, or both, with attachments, CC, BCC, and a reply-to address.

**Required fields.** **From Email** and **To Email** must not be empty. Both accept an address, or a name with an address, for example `Nathan Doe <nate@example.com>`. **CC Email**, **BCC Email**, and **Reply To** are optional.

**Email Format.** The default is HTML.

- **Text**: sends **Text** as plain text.
- **HTML**: sends **HTML** as HTML.
- **Both**: sends both. The recipient's mail client chooses which one to show.

**Attribution.** **Append zerodot Attribution** is on by default. It adds the line "This email was sent automatically with zerodot" to the end of the body. For HTML, the line goes below the HTML, after a horizontal rule. For text, it goes after `---`. With **Both**, only the HTML part gets the line. If **HTML** is empty, the text part gets it. Turn it off to send the body as it is.

**Attachments.** Set **Attachments** to the names of binary properties of the input, separated by commas. For example, `data` or `report,chart`. The file name comes from the binary data. If it has none, the name is `unknown`. Each attachment also has its property name as its content ID. To show an attachment in the body, use `<img src="cid:data">`. If a named property does not exist in the input, the node stops with an error.

**Ignore SSL Issues (Insecure).** Off by default. When on, the node accepts a certificate that cannot be checked.

**Output.** The output is the result that the mail library gives for the send. It includes `messageId`, `accepted`, `rejected`, and `response`.

**Destructive operations.** The node does not delete mail. It sends one email each time it runs, so a run that is repeated sends the email again.

### On new email (IMAP) (`trigger.email_imap`)

A trigger. It starts a run for each new unread mail in a mailbox. It uses the IMAP connection of the server, and the server tells the trigger when new mail arrives. It does not poll on a timer.

**Options.**

- **Mailbox**: the mailbox to watch. The default is `INBOX`.
- **Action**: what to do with a mail after its run starts.
  - **Mark as read** (default): sets the `\Seen` flag on the mail.
  - **Nothing**: leaves the mail as it is. Each mail still starts one run while the trigger runs.
- **Format**: the shape of the run input.
  - **Simple** (default): the subject, addresses, text, HTML, and a list of the attachments.
  - **Resolved**: the same as Simple, and the attachments as binary data.
  - **Raw**: the whole message as base64 text.

**Output shape.** In Simple and Resolved, each run input has:

- `uid`, `messageId`, `subject`, `date` (ISO 8601 text), `text`, and `html`. `html` is `null` when the mail has none.
- `from`, `to`, `cc`, `bcc`, and `replyTo`. Each one has a `text` line and a `value` list of `{ name, address }`.
- `attachments`: a list of `fileName`, `mimeType`, and `size`.

A value that the mail does not have is `null`.

In Resolved, each attachment is also in `binary` as `attachment_0`, `attachment_1`, and so on. The binary data has the file name and the type of the file. In Raw, the input is `{ uid, raw }`.

**First run.** When the trigger starts, it starts one run for each unread mail that is already in the mailbox, oldest first. After that, it starts one run for each new unread mail.

**Duplicates.** The trigger keeps the IDs of the last 5000 mails in memory, so it does not start two runs for one mail while it runs. This memory is lost when the trigger restarts. With **Action** set to **Nothing**, a mail that is still unread can start a run again after a restart. With **Mark as read**, the mail is no longer unread after its run starts, so it does not start again.

**Connection failures.** The trigger does not reconnect by itself. When the connection fails or closes, the trigger reports an error. The worker then restarts it.

**Mail that is not unread.** The trigger only looks at unread mail. A mail that is already read never starts a run.

## Credentials

### SMTP (`smtp`)

Used by Send Email. The fields are saved as text.

- `user` (optional): the user name for login. If `user` and `password` are both empty, the node does not log in.
- `password` (secret, optional): the password for login.
- `host` (required): the name of the SMTP server, for example `smtp.example.com`.
- `port` (optional): the port, a number of up to 5 digits. Empty means 465 when `secure` is on, and 587 when `secure` is off (STARTTLS).
- `secure`: `true` or `false`. Empty means `true`, which uses SSL/TLS from the start.
- `disableStartTls`: `true` or `false`. It applies only when `secure` is `false`. When `true`, the node does not upgrade the connection with STARTTLS.
- `hostName` (optional): the client name that the node sends to the server.

The credential test connects to the server and checks the login, with a 10 second connection and greeting timeout.

Setup:

1. Get the host, port, and login details from your mail provider or server.
2. In zerodot, create an **SMTP** credential.
3. Enter `host`. Enter `port`, `user`, and `password` if your server needs them.
4. Set `secure` to `true` for port 465. Set it to `false` for STARTTLS on port 587.
5. Run the credential test.

### IMAP (`imap`)

Used by On new email (IMAP). The fields are saved as text.

- `user` (required): the user name for login.
- `password` (secret, required): the password for login.
- `host` (required): the name of the IMAP server, for example `imap.example.com`.
- `port` (optional): the port, a number of up to 5 digits. Empty means 993 when `secure` is `true`, and 143 when it is `false`.
- `secure`: `true` or `false`. Empty means `true`.
- `allowUnauthorizedCerts`: `true` or `false`. When `true`, the node accepts a certificate that cannot be checked.

The credential test connects to the server and logs out, with a 10 second connection timeout.

Setup:

1. Get the host, port, and login details from your mail provider or server.
2. In zerodot, create an **IMAP** credential.
3. Enter `user`, `password`, and `host`. Enter `port` if it is not the default.
4. Set `secure` to `true` for an SSL/TLS connection.
5. Run the credential test.

## License

AGPL-3.0-only
