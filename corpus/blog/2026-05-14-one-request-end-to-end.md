# One request, end to end: how the Ferrylog MCP server gets its requests

This post follows one request from the moment an MCP host sends it to the moment the tool's answer comes back. It is
the example to read if you want to see how an MCP server gets its requests.

### The request the host sends

The person in the chat asks for the next ferry from Gullmere to Otter Quay. The model in the host decides to call
`find_crossing`, and the host sends this request to the server's `/mcp` endpoint with HTTP POST:

```json
{"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "find_crossing", "arguments": {"from": "Gullmere", "to": "Otter Quay", "after": "14:30"}}}
```

### Where the server receives it

Every request enters the server through one function, the HTTP entry point, which the server's runtime calls once
per request. It checks the token first, then the rate limit, then reads the JSON-RPC message from the body and hands
it to the method it names. The code is in the `code/` folder; this post describes what it does rather than repeat it.

### The method and the tool

The message's method is `tools/call`, so the server looks up the tool by name, checks the arguments against its
schema, and runs it. `find_crossing` reads the timetable and finds the 15:10 sailing on the vessel Kittiwake.

### The answer

The server wraps the tool's text in a JSON-RPC response with the same `id`, 7, and sends it back as the HTTP
response. The host gives the text to the model, and the model answers the person.

### What can stop a request

A request can stop at three points before it reaches a tool: a 401 when the token is missing, a 429 when the rate
limit is spent, and a JSON-RPC error when the body or the method is wrong.
