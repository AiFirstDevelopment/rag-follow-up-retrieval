# Ferrylog overview

Ferrylog is a small MCP server for a ferry timetable. It answers questions about sailings between the four ports of
the invented Wrenhaven Sound: Wrenhaven, Gullmere, Saltcombe Point and Otter Quay. An MCP host such as a chat
application connects to it, lists its tools, and calls them on behalf of the person in the chat.

### What the server does

The server exposes three tools: `list_departures`, `find_crossing` and `fare_for`. Each tool reads the published
timetable, which is loaded once when the server starts. The server never books a ticket and never stores who asked.

Every MCP request the server receives is a JSON-RPC 2.0 message sent over HTTP POST to the `/mcp` endpoint. The
server checks the request's bearer token, checks the caller's rate limit, and then passes the message to the method
it names: `initialize`, `tools/list` or `tools/call`.

### Who runs it

The ferry operator runs one Ferrylog server for the public. You can also run your own copy against a timetable file;
the code is in the `code/` folder of this document set.

### What a request looks like

A request to the server is a POST with `Content-Type: application/json` and a body such as
`{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}`. The server answers with a JSON-RPC response that carries the
same `id`. A request without a valid token gets a 401 response instead, described on the Authentication page.

### Versions

The server speaks the MCP protocol revisions 2025-06-18 and 2025-11-25. The host and the server agree on one
revision during `initialize`.
