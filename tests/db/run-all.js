// Runs every test file here at the same time. Each one has its own database, so they can't affect each other.
const { spawn } = require("node:child_process");
const fs = require("node:fs");

for (const file of fs.readdirSync(__dirname).filter((name) => name.endsWith(".test.js"))) {
  const child = spawn(process.execPath, [file], { cwd: __dirname });
  let output = "";
  child.stdout.on("data", (text) => (output += text));
  child.stderr.on("data", (text) => (output += text));
  child.on("close", (code) => {
    console.log(`\n${file}\n${output.trim()}`);
    if (code !== 0) {
      process.exitCode = 1;
    }
  });
}
