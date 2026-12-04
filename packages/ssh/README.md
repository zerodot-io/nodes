# @zerodot/ssh

Run commands on a server over SSH. List, download, upload, rename, and delete files over FTP and SFTP. Use it to manage servers and to move files. Connect with an SSH credential for SSH and SFTP, and an FTP credential for FTP.

## Install

In zerodot, go to **System > Nodes** and install **SSH, FTP and SFTP**.

Manual: install `@zerodot/ssh` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### SSH (`ssh.execute`)

Runs one command on a server. The node is not available as a tool for a model.

- **Command** (required): the command to run. For example, `uptime`.
- **Working Directory**: the folder to run the command in. When it is empty, the command runs in the home folder of the user.
- **Fail on Non-Zero Exit**: when it is on, the node fails if the exit code is not 0. The error gives the exit code and the text of stderr, or of stdout when stderr is empty.

**Output.** The output is an object with `exitCode`, `stdout`, and `stderr`. The text is read as UTF-8. If the server gives no exit code, `exitCode` is `-1`.

**Working directory.** When **Working Directory** is set, the node runs `cd` to that folder, then the command. The folder name is quoted.

**Limits.** The output of stdout and stderr together can be up to 1 MiB. A larger output fails the run. The node has no timeout setting. It waits up to 15 seconds for the connection to be ready.

**Destructive operations.** The node runs the command as it is. It does not check the command or ask for a confirmation.

**Binary data.** The node does not read or write binary data.

### FTP (`ftp.files`)

Works with files on an FTP server. Its operations are the same as those of SFTP. The node is not available as a tool for a model. The FTP client timeout is 30 seconds.

### SFTP (`sftp.files`)

Works with files on an SFTP server. Its operations are the same as those of FTP. The node is not available as a tool for a model. The differences are in the notes below.

### File operations (FTP and SFTP)

Both file nodes have these operations. Set **Operation** to one of them.

- **List**: list the files and folders in a folder. **Path** is the folder (default `/`). With **Recursive** on, the node also goes into the subfolders. The output is `{ "items": [...] }`. Each item has `name`, `path`, `type` (`file`, `directory`, `link`, or `other`), `size`, and `modifiedAt`. In SFTP, `modifiedAt` is always a time. In FTP, it can be `null`.
- **Download**: get a file as binary data. **Path** is the file. The file goes to `binary.<Binary Field>`. **Binary Field** is `data` by default. The output is `{ "path", "binary" }`.
- **Upload**: send a binary field of the input to the server. **Binary Field** is the name of the field to read. **Path** is the target file. When **Path** ends with `/`, the file keeps its own name from the input, or the name of the field when the input has none. The output is `{ "path", "size" }`.
- **Rename or Move**: rename or move a file or a folder. **New Path** is required. The output is `{ "path": <new path>, "oldPath": <old path> }`.
- **Delete**: delete a file or a folder. Turn on **Folder** for a folder. With **Folder** and **Recursive** on, the node deletes the content of the folder too. The output is `{ "path", "deleted": true }`.

**Upload.** The node does not check whether a file exists at the target path. An upload can replace the file. In FTP, the node creates the parent folder when it is missing. In SFTP, it does not create folders, so the folder must exist.

**Delete.** Delete removes files and folders on the server. The node does not ask for a confirmation. In SFTP, a folder without **Recursive** must be empty. In FTP, a folder without **Recursive** is removed with the `RMD` command.

**Download and upload size.** The node keeps the file in memory as a buffer.

**Errors.** Errors from the server fail the run.

**Binary data.** See **Download** and **Upload** above. The binary data uses base64 in the input.

## Credentials

### SSH (`ssh`)

Used by the SSH node and the SFTP node.

- **Host** (`host`): the host name. Required.
- **Port** (`port`): digits only. The default is 22.
- **Username** (`username`): the login name. Required.
- **Auth Type** (`authType`): `password` (the default) or `privateKey`.
- **Password** (`password`): the password. Secret. Required when **Auth Type** is not `privateKey`.
- **Private Key** (`privateKey`): the private key in PEM format, as text. Secret. Required when **Auth Type** is `privateKey`.
- **Passphrase** (`passphrase`): the passphrase of the private key. Secret. Optional.

The secret fields are **Password**, **Private Key**, and **Passphrase**. Testing the credential connects to the server and closes the connection.

Setup steps:

1. In zerodot, create an **SSH** credential.
2. Set **Host** and **Username**. Set **Port** if the server does not use port 22.
3. Set **Auth Type**. For a password, paste it into **Password**. For a key, paste the PEM key into **Private Key**, and the passphrase into **Passphrase** if the key has one.
4. Save the credential. zerodot connects to the server to test it.

### FTP (`ftp`)

Used by the FTP node.

- **Host** (`host`): the host name. Required.
- **Port** (`port`): digits only. The default is 21.
- **Username** (`username`): the login name. Optional. When it is empty, the node logs in as `anonymous`.
- **Password** (`password`): the password. Secret. Optional. When it is empty, the node uses `anonymous@`.
- **Secure** (`secure`): `true` or `false`. When it is `true`, the node uses FTPS (TLS). The default is `false`.

The secret field is **Password**. Testing the credential logs in to the server.

Setup steps:

1. In zerodot, create an **FTP** credential.
2. Set **Host**. Set **Port** if the server does not use port 21.
3. Set **Username** and **Password**. Leave them empty to log in as anonymous.
4. Set **Secure** to `true` for FTPS.
5. Save the credential. zerodot logs in to the server to test it.

## License

AGPL-3.0-only
