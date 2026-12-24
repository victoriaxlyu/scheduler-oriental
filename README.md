# Oriental Cafe Scheduler

A web app for scheduling cafe staff, made to work on iPhone and laptop. It is plain HTML, CSS
and JavaScript: nothing to install and no build step.

- **Employees** see the schedule, drop and claim shifts, and mark and confirm their availability.
- **The manager** builds and publishes each schedule period, approves claims, manages staff and roles, and
  sees the team's availability.

It currently runs on sample data with no accounts or server, so **reloading the page resets your
changes**. [docs/SPEC.md](docs/SPEC.md) describes the full plan, including parts not built yet.

## Open the app

Double-click `index.html`, or on a Mac run this from the project folder:

```sh
open index.html
```

Use **Viewing as** at the top to switch between the manager and an employee.

## Run the tests

You need [Node.js](https://nodejs.org). From the project folder:

```sh
node tests/shifts.test.js
node tests/staff.test.js
node tests/labels.test.js
node tests/schedule.test.js
node tests/hours.test.js
```

Each test prints `PASS` or `FAIL`. Tests named "YOUR TURN" fail until that rule is written.

## Folders

| Folder | What's in it |
| --- | --- |
| `css/` | Styles |
| `js/` | Shift and staff rules, text helpers, sample data and the page code (`app.js`, and `builder.js` for the Schedule Builder) |
| `tests/` | Tests for the rules and text helpers |
| `docs/` | The spec, plus earlier design notes and plans |
