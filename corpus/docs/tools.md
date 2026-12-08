# Tools

The Ferrylog server has three tools. Each one reads the timetable and changes nothing.

### list_departures

`list_departures` returns the sailings that leave one port on one day. Its arguments are `port`, one of the four
port names, and `date`, a day in the form `YYYY-MM-DD`. The result lists each sailing's time, its destination and
its vessel.

### find_crossing

`find_crossing` finds the next sailing from one port to another after a given time. Its arguments are `from`, `to`
and `after`, a time in the form `HH:MM`. When no sailing is left that day, it says so and names the first sailing the
next morning.

### fare_for

`fare_for` returns the published fare for one crossing. Its arguments are `from`, `to` and `passenger`, which is
`adult`, `child` or `cyclist`. Fares are in dollars and include the harbour fee.

### Tool errors

When a tool cannot answer, for example because the port name is unknown, the server returns a tool result with
`isError: true` and a sentence that says what was wrong. A malformed request, as opposed to a tool that failed,
gets a JSON-RPC error instead.

### Adding a tool

A tool is a name, a description, an input schema and a function. The tools are registered in one list in the server's
code, and `tools/list` returns that list.
