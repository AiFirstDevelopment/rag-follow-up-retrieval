# Running your own server

You can run a Ferrylog server of your own against a timetable file, for a harbour that is not in Wrenhaven Sound.

### What you need

Node 20 or later, a timetable file in the format below, and an authorization server that issues bearer tokens. The
server does not issue tokens itself.

### The timetable file

The timetable is one JSON file with a list of sailings. Each sailing has `from`, `to`, `departs`, `arrives`,
`vessel` and `days`, the days of the week it runs. The server reads the file once when it starts.

### Starting the server

Run the server with the path to the timetable and the URL of the authorization server. It listens on port 8080 and
answers every request on `/mcp`. Put it behind a proxy that terminates HTTPS.

### Logs

The server writes one line per request: the time, the JSON-RPC method, the status it answered and how long it took.
It never writes the token or the request's arguments.
