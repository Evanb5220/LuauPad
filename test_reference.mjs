// Run with Node 20+ and the built LuauPad runner. No network access required.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const read = (name) => readFileSync(new URL(name, import.meta.url));
const { analyze, symbols } = await import(
  "data:text/javascript;base64," + read("lookup.js").toString("base64")
);
const entries = JSON.parse(read("library.json"));
const ids = new Set(entries.map((p) => p.id));
assert.equal(ids.size, entries.length);
for (const id of symbols.values()) assert(ids.has(id), id);
function exec(code, fields = {}) {
  const r = spawnSync(process.argv[2], [], {
    input: JSON.stringify({ code, ...fields }) + "\n",
    encoding: "utf8",
    timeout: 4000,
  });
  assert.equal(r.status, 0, r.stderr || code);
  return r.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}
function scan(code, fragment = code) {
  const offset = code.indexOf(fragment);
  assert(offset >= 0);
  const from = Buffer.byteLength(code.slice(0, offset));
  const [result] = exec(code, {
    op: "lookup",
    from,
    to: from + Buffer.byteLength(fragment),
  });
  assert.equal(result.event, "lookup");
  return analyze(result.tokens);
}
for (const page of entries) {
  for (const id of page.related) assert(ids.has(id), id);
  for (const field of [
    "brief",
    "technical",
    "syntax",
    "example",
    "output",
    "challenge",
    "pitfall",
    "hint",
    "solution",
  ])
    assert(page[field], page.id);
  for (const code of [page.example, page.solution]) {
    const events = exec(code);
    assert(events.at(-1).ok, code);
    assert.deepEqual(exec(code, { check: true })[0].issues, [], code);
    if (code === page.example)
      assert.equal(
        events
          .filter((e) => e.event === "print")
          .map((e) => e.text)
          .join("\n"),
        page.output,
        page.id,
      );
    const lookup = scan(code);
    for (const token of lookup.details) assert(ids.has(token.id), token.id);
    if (page.section === "Programming patterns" && code === page.example)
      assert(lookup.patterns.includes(page.id), page.id);
  }
}
const example = entries.find((p) => p.id === "accumulator").example;
const matches = scan(example);
for (const concept of [
  "function",
  "parameter",
  "local",
  "iteration",
  "underscore",
  "compound",
  "return",
])
  assert(matches.concepts.includes(concept), concept);
assert.equal(scan(example, "{ number }").details[0].label, "Table type");
assert.deepEqual(
  scan('local text = "🪴"; local v = 2; v += 3', "+=").concepts,
  ["compound"],
);
assert.deepEqual(
  scan('-- for _, v in nums do\nprint("x += 1")', "-- for _, v in nums do")
    .concepts,
  ["comment"],
);
assert.deepEqual(scan('local s = "count += 1"').patterns, []);
assert(scan("local x = math.random(1, 6)").concepts.includes("random"));
assert(
  !scan("local math = {random = 3}; print(math.random)").concepts.includes(
    "random",
  ),
);
assert.equal(scan(example, "nums:").details[0].label, "Function parameter");
console.log(
  entries.length +
    " reference examples, solutions, outputs and selection checks passed",
);
