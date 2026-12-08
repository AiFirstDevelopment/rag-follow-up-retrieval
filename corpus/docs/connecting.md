# Connecting an MCP host

This page shows how an MCP host connects to the Ferrylog server and sends its first requests.

### The endpoint

The server listens on one URL, `https://ferrylog.example/mcp`. Every request goes to that URL with HTTP POST.
There is no separate URL per tool: the JSON-RPC method in the request body says what the host wants.

### Adding the server to a host

Most hosts take the server's URL and a name. In a host that reads a configuration file, add an entry with the type
`http` and the URL above. The host then sends an `initialize` request, and the server answers with its name,
its version and the protocol revision it accepts.

### The first request

The first request a host sends is `initialize`. It carries the protocol revision the host prefers and the host's
name. The server answers with the revision both sides will use. If the request has no token, the server answers
401 and the host starts the sign-in described on the Authentication page.

### Listing the tools

After `initialize`, the host sends a `tools/list` request. The server answers with the three tools, each with its
name, a description and the JSON schema of its arguments. The host shows these tools to the model in the chat.

### Calling a tool

To call a tool, the host sends a `tools/call` request with the tool's name and its arguments. The server checks the
arguments against the tool's schema, runs the tool, and answers with the result as text content. A request with
arguments that do not match the schema gets a JSON-RPC error with the code -32602.

### Keeping the connection

The server keeps no session between requests. Each request carries its own token, and the server checks it every
time. A host may send requests in parallel.
