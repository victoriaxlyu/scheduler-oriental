// Works out what changed, so a save sends only that. Used by the page and by the tests
// (tests/changes.test.js). Nothing here talks to the database.
//
// The manager's changes are made on a copy of the data. Comparing the copy with the original tells us
// what to save: moving one shift sends one shift, not all of them.

// ----- YOUR TURN: changesBetween -----
// tests/changes.test.js already has tests for it. Run `node tests/changes.test.js` until they all PASS.

// before and after are two versions of the same list, like shifts. key is the name of the property that
// tells items apart: "id" for shifts, "start" for periods.
// Returns { added, changed, removed }, three lists of items:
//   added     in after, but not in before
//   changed   in both, but something about it is different (the version from after)
//   removed   in before, but not in after
//
// Hints:
//   1. To find an item's partner in the other list, compare item[key]. With key = "id", item[key] is the
//      same as item.id. The square brackets let a variable say which property you want.
//   2. .find() gives undefined when there's no partner. That's how you spot added and removed ones.
//   3. { a: 1 } === { a: 1 } is false: === asks "is it the very same object?". JSON.stringify(item) turns an
//      item into text, lists inside it included, and texts compare the way you want.
//   4. Match by key, not by position, so putting the list in another order doesn't count as a change.
function changesBetween(before, after, key = "id") {
  throw new Error("changesBetween isn't written yet");
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { changesBetween };
}
