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

Use **Viewing as** (top right on a laptop, under **More** on a phone) to switch between the manager and an employee.

## Run the tests

You need [Node.js](https://nodejs.org). From the project folder:

```sh
node tests/shifts.test.js
node tests/staff.test.js
node tests/labels.test.js
node tests/schedule.test.js
node tests/hours.test.js
node tests/privacy.test.js
node tests/changes.test.js
node tests/demo-store.test.js
```

The database rules have their own tests, which need `npm install` once: `cd tests/db`, then `npm test`.

Each test prints `PASS` or `FAIL`. Tests named "YOUR TURN" fail until that rule is written.

## Folders

| Folder | What's in it |
| --- | --- |
| `css/` | Styles |
| `js/` | Shift and staff rules, text helpers, sample data and the page code (`app.js`, `my-pages.js` for the employee's own pages, and `builder.js` for the manager's Schedule) |
| `tests/` | Tests for the rules and text helpers |
| `docs/` | The spec, the design (`DESIGN.md`), plus earlier design notes and plans |
