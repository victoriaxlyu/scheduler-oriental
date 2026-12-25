// Works out what changed, so a save sends only that. Used by the page and by the tests
// (tests/changes.test.js). Nothing here talks to the database.
//
// The manager's changes are made on a copy of the data. Comparing the copy with the original tells us
// what to save: moving one shift sends one shift, not all of them.

// ----- changesBetween -----

// before and after are two versions of the same list, like shifts. key is the name of the property that
// tells items apart: "id" for shifts, "start" for periods.
// Returns { added, changed, removed }, three lists of items:
//   added     in after, but not in before
//   changed   in both, but something about it is different (the version from after)
//   removed   in before, but not in after

function changesBetween(before, after, key = "id") {
  // finds item's partner in the other list, or undefined
  const partnerIn = (list, item) => list.find((other) => other[key] === item[key]);

  const added = after.filter((item) => partnerIn(before, item) === undefined);

  const removed = before.filter((item) => partnerIn(after, item) === undefined);

  const changed = after.filter((item) => {
    const old = partnerIn(before, item);
    return old !== undefined && JSON.stringify(old) !== JSON.stringify(item);
  });

  return { added, changed, removed };
}

// Lets Node's require() use these functions. Browsers skip this.
if (typeof module !== "undefined") {
  module.exports = { changesBetween };
}
