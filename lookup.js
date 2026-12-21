// Map Luau tokens and parser roles to reference pages. Pattern results are
// suggestions about intent, kept separate from structural matches.
export const symbols = new Map();
for (const [page, words] of Object.entries({
  local: "local",
  function: "function",
  return: "return",
  iteration: "in",
  numeric: "for",
  condition: "if then elseif else",
  scope: "do end",
  while: "while",
  repeat: "repeat until",
  break: "break",
  continue: "continue",
  logic: "and or not",
  boolean: "true false",
  nil: "nil",
  assign: "=",
  compound: "+= -= *= /= //= %= ^= ..=",
  arithmetic: "+ - * / ^",
  divide: "// %",
  compare: "== ~= < > <= >=",
  concat: "..",
  length: "#",
  underscore: "_",
  table: "{ }",
  array: "[ ]",
  dictionary: ".",
  call: "( )",
  multiple: ",",
  varargs: "...",
  annotations: ": ->",
  optional: "?",
  cast: "::",
  union: "|",
  alias: "type export",
  comment: "-- --[[",
  interpolation: "`",
  typefn: "typeof",
  print: "print",
  assert: "assert",
  error: "error",
  pcall: "pcall",
  tonumber: "tonumber",
  tostring: "tostring",
  pairs: "ipairs pairs",
  random: "math.random",
  round: "math.round math.floor math.ceil",
  abs: "math.abs",
  sqrt: "math.sqrt",
  minmax: "math.min math.max",
  clamp: "math.clamp",
  insert: "table.insert",
  remove: "table.remove",
  join: "table.concat",
  sort: "table.sort",
  split: "string.split",
  find: "string.find",
  sub: "string.sub",
  format: "string.format",
}))
  for (const word of words.split(" ")) symbols.set(word, page);
const roles = {
  tableType: ["annotations", "Table type"],
  typeName: ["annotations", "Type name"],
  shadow: ["shadow", "Shadowing declaration"],
  declaration: ["local", "Local declaration"],
  parameter: ["parameter", "Function parameter"],
  numericVar: ["numeric", "Loop index"],
  loopVar: ["iteration", "Loop variable"],
  functionName: ["function", "Function name"],
  field: ["dictionary", "Field name"],
  captured: ["closure", "Captured variable"],
  reference: ["name", "Local reference"],
  global: ["name", "Global reference"],
  comment: ["comment", "Comment"],
  string: ["string", "String literal"],
  number: ["number", "Numeric literal"],
  interpolation: ["interpolation", "Interpolated text"],
  name: ["name", "Identifier"],
  expression: ["expression", "If expression"],
  iteration: ["iteration", "Generic for loop"],
  numeric: ["numeric", "Numeric for loop"],
  function: ["function", "Local function"],
  call: ["call", "Function call"],
};
const punctuation = new Map(
  Object.entries({
    "(": "Opening parenthesis",
    ")": "Closing parenthesis",
    ",": "Separator",
    ";": "Statement separator",
    "=": "Assignment",
    end: "Block end",
    do: "Block opening",
    then: "Branch opening",
    in: "Iterator separator",
  }),
);
export function analyze(tokens) {
  const concepts = new Set(),
    patterns = new Set(),
    details = [];
  const clean = tokens.filter((t) => t[2] !== "comment");
  const words = clean.map(([, w, k]) =>
    ["string", "interpolation"].includes(k) ? "<text>" : w,
  );
  const positions = new Map(clean.map((t, i) => [t, i]));
  const add = (id) => concepts.add(id);
  for (const t of tokens) {
    const [line, w, k] = t,
      i = positions.get(t),
      prev = words[i - 1],
      next = words[i + 1];
    let [id, label] = Object.hasOwn(roles, k)
      ? roles[k]
      : [symbols.get(w) || "scope", null];
    let primary = true;
    if (k === "comment" || k === "string" || k === "interpolation") {
      if (k === "string" && w.includes("\\")) add("escape");
    } else if (w === "_") {
      id = "underscore";
      label = "Intentionally unused name";
    } else if (w === "type" && next === "(" && k === "global") {
      id = "typefn";
      label = "Runtime type check";
    } else if (
      k === "global" &&
      next === "." &&
      symbols.has(w + "." + words[i + 2])
    ) {
      id = symbols.get(w + "." + words[i + 2]);
      label = "Standard library";
    } else if (
      k === "field" &&
      prev === "." &&
      symbols.has(words[i - 2] + "." + w) &&
      clean[i - 2]?.[2] === "global"
    ) {
      id = symbols.get(words[i - 2] + "." + w);
      label = "Library member";
    } else if (k === "global" && symbols.has(w)) {
      id = symbols.get(w);
      label = "Built-in function";
    } else if (k === "reference" && next === "(") {
      id = "call";
      label = "Local function call";
    } else if (w === "function" && next === "(") {
      id = "anonymous";
      label = "Function expression";
    } else if (
      w === ":" &&
      words[i + 2] === "(" &&
      clean[i + 1]?.[2] === "field"
    ) {
      id = "method";
      label = "Method receiver";
    } else if (w === "type" && k === "name") {
      id = "alias";
      label = "Type declaration";
    } else if (k === "name" && prev === ":") {
      id = "annotations";
      label = "Type name";
    } else if (
      ["(", ")", ",", ";", "end", "then", "in", "}", "]", "."].includes(w)
    ) {
      primary = false;
      label = punctuation.get(w) || null;
      if (
        w === "(" &&
        ["global", "reference", "call", "field"].includes(clean[i - 1]?.[2])
      )
        add("call");
      if (w === "." && clean[i - 1]?.[2] !== "global") add("dictionary");
    } else if (
      k === "reference" ||
      k === "global" ||
      k === "name" ||
      k === "functionName"
    )
      primary = false;
    else if (
      w === "do" &&
      words
        .slice(Math.max(0, i - 10), i)
        .some((s) => ["for", "while"].includes(s))
    )
      primary = false;
    if (primary) add(id);
    details.push({ line, w, id, label: label || punctuation.get(w) });
  }
  const stack = [];
  let pendingLoop = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i],
      prior = words[i - 1],
      next = words[i + 1],
      kind = clean[i][2];
    if (w === "function") stack.push({ fn: next === "(" ? null : next });
    if (w === "for" || w === "while") pendingLoop = true;
    if (w === "repeat" || w === "do") {
      const loop = w === "repeat" || pendingLoop;
      if (loop && stack.some((s) => s.loop)) patterns.add("nested");
      stack.push({ loop, repeat: w === "repeat" });
      pendingLoop = false;
    }
    if (w === "if" && kind !== "expression") stack.push({ test: true });
    if (w === "end" || w === "until") stack.pop();
    if (w === "return" && stack.some((s) => s.test)) patterns.add("early");
    if (
      (w === "break" || w === "return") &&
      stack.some((s) => s.loop) &&
      stack.some((s) => s.test) &&
      words.slice(Math.max(0, i - 10), i).includes("==")
    )
      patterns.add("search");
    if (next === "(" && prior !== "function" && stack.some((s) => s.fn === w))
      patterns.add("recursion");
    if (w === "=" && ["true", "false"].includes(next)) patterns.add("flag");
    if (
      w === "=" &&
      words[i - 2] === "," &&
      words[i + 2] === "," &&
      next === prior &&
      words[i - 3] === words[i + 3] &&
      words[i - 3]
    )
      patterns.add("swap");
    if (w === "+=" || (w === "=" && prior === next && words[i + 2] === "+")) {
      const v = words[i + (w === "=" ? 3 : 1)];
      if (v) patterns.add(v === "1" ? "counter" : "accumulator");
    }
  }
  if (!concepts.size && details.length) add(details[0].id);
  return { concepts: [...concepts], patterns: [...patterns], details };
}
