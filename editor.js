import { reference, keywordHover } from "./reference.js";
import { indentationGuides } from "./guides.js";
import {
  EditorView,
  gutter,
  GutterMarker,
  hoverTooltip,
  keymap,
  Decoration,
} from "@codemirror/view";
import { EditorState, Prec, StateEffect } from "@codemirror/state";
import {
  StreamLanguage,
  HighlightStyle,
  syntaxHighlighting,
  indentUnit,
  foldService,
  syntaxTree,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { setDiagnostics } from "@codemirror/lint";
import { acceptCompletion, autocompletion } from "@codemirror/autocomplete";
import { indentWithTab } from "@codemirror/commands";
import { RangeSet } from "@codemirror/state";
const $ = (id) => document.getElementById(id),
  el = (tag, text = "", cls = "") => {
    const n = document.createElement(tag);
    n.textContent = text;
    n.className = cls;
    return n;
  };
const defs = [
  ["theme", "Theme", ["Studio Dark", "Midnight", "Light"]],
  ["font", "Font", ["Monospace", "Menlo", "Consolas", "Courier New"]],
  ["size", "Font size", 14, 10, 32],
  ["indent", "Spaces per tab", 4, 1, 8],
  ["memory", "VM memory (MB)", 64, 4, 2048],
  ["output", "Output lines", 2000, 10, 50000],
  ["timeout", "Timeout (s, 0 off)", 0, 0, 86400],
  ["warning", "Loop alert (s)", 5, 1, 3600],
  ["pairs", "Close pairs", true],
  ["ends", "Complete blocks", true],
  ["wrap", "Word wrap", false],
  ["suggest", "Suggestions", true],
  ["lint", "Live diagnostics", true],
  ["types", "Type hints on hover", true],
  ["folding", "Code folding", true],
  ["matching", "Match brackets", true],
  ["guides", "Indentation guides", ["Classic", "Color-coded", "Off"]],
];
let prefs = {},
  tabs = [],
  current,
  view,
  serial = 0,
  run = null,
  frameLine = 0,
  checkTimer,
  closing,
  streams = {},
  checking,
  formatting,
  collapsed = false,
  height = 175;
for (const [k, label, d, min, max] of defs) {
  const a = el("label", label),
    i = el(Array.isArray(d) ? "select" : "input");
  i.id = "p" + k;
  if (Array.isArray(d)) d.forEach((x) => i.add(new Option(x, x)));
  else if (typeof d === "boolean") i.type = "checkbox";
  else Object.assign(i, { type: "number", min, max, required: true });
  prefs[k] = Array.isArray(d) ? d[0] : d;
  a.append(i);
  $("fields").append(a);
}
const send = (op, data = {}) => {
  const msg = { op, ...data };
  if (window.webkit?.messageHandlers?.host)
    window.webkit.messageHandlers.host.postMessage(msg);
  else if (window.pywebview?.api) window.pywebview.api.send(msg);
};
function apply() {
  const root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.style.setProperty("--size", prefs.size + "px");
  root.style.setProperty(
    "--font",
    prefs.font === "Monospace"
      ? "Menlo, Consolas, monospace"
      : prefs.font + ", monospace",
  );
  root.style.setProperty("--height", (collapsed ? 33 : height) + "px");
  $("spaces").textContent = "Spaces: " + prefs.indent;
}
function settings() {
  for (const k in prefs)
    if ($("p" + k))
      $("p" + k)[typeof prefs[k] === "boolean" ? "checked" : "value"] =
        prefs[k];
  $("settings").showModal();
}
$("prefs").onsubmit = (e) => {
  e.preventDefault();
  for (const k in prefs) {
    const i = $("p" + k);
    if (i)
      prefs[k] =
        i.type === "checkbox"
          ? i.checked
          : i.type === "number"
            ? +i.value
            : i.value;
  }
  $("settings").close();
  apply();
  for (const t of tabs)
    if (t.state)
      t.state = t.state.update({
        effects: StateEffect.reconfigure.of(extensions(t)),
      }).state;
  select(current);
  persist();
};
$("cancel").onclick = () => $("settings").close();
const math = {
  abs: "x|Absolute value",
  acos: "x|Arc cosine in radians",
  asin: "x|Arc sine in radians",
  atan: "x|Arc tangent in radians",
  atan2: "y, x|Angle in radians using both signs",
  ceil: "x|Round up",
  clamp: "x, min, max|Keep x within the given bounds",
  cos: "x|Cosine of an angle in radians",
  cosh: "x|Hyperbolic cosine",
  deg: "radians|Convert radians to degrees",
  exp: "x|Raise e to the given power",
  floor: "x|Round down",
  fmod: "x, y|Remainder after division",
  frexp: "x|Return significand and exponent",
  huge: "|Positive infinity",
  ldexp: "m, e|Multiply m by 2 to the power e",
  lerp: "a, b, t|Linear interpolation",
  log: "x, base?|Logarithm, natural by default",
  log10: "x|Base 10 logarithm",
  max: "x, ...|Largest argument",
  min: "x, ...|Smallest argument",
  modf: "x|Return integer and fractional parts",
  noise: "x, y?, z?|Perlin noise",
  pi: "|Ratio of circumference to diameter",
  pow: "x, y|Raise x to the power y",
  rad: "degrees|Convert degrees to radians",
  random: "min?, max?|Random fraction, or integer in an inclusive range",
  randomseed: "seed|Reset the random sequence",
  round: "x|Round to the nearest integer",
  sign: "x|Return -1, 0 or 1",
  sin: "x|Sine of an angle in radians",
  sinh: "x|Hyperbolic sine",
  sqrt: "x|Square root",
  tan: "x|Tangent of an angle in radians",
  tanh: "x|Hyperbolic tangent",
};
const libraries = {
  math: Object.keys(math).join(" "),
  string:
    "byte char find format gmatch gsub len lower match pack packsize rep reverse split sub unpack upper",
  table:
    "clear clone concat create find foreach foreachi freeze getn insert isfrozen maxn move pack remove sort unpack",
  os: "clock date difftime time",
  coroutine: "close create isyieldable resume running status wrap yield",
  utf8: "char charpattern codepoint codes len offset",
  debug: "info traceback",
  bit32:
    "arshift band bnot bor btest bxor byteswap countlz countrz extract lrotate lshift replace rrotate rshift",
  buffer:
    "create fromstring tostring len readi8 readu8 readi16 readu16 readi32 readu32 readf32 readf64 readstring writei8 writeu8 writei16 writeu16 writei32 writeu32 writef32 writef64 writestring copy fill",
};
const keywords =
  "and break continue do else elseif end export false for function if in local nil not or repeat return then true until while".split(
    " ",
  );
const globals =
  "input print assert error getmetatable ipairs next pairs pcall rawequal rawget rawlen rawset select setmetatable tonumber tostring type typeof unpack xpcall gcinfo newproxy"
    .split(" ")
    .concat(Object.keys(libraries));
function complete(ctx) {
  const match = ctx.matchBefore(/(?:[\w]+\.)?\w*/);
  if (
    !match ||
    (!match.text && !ctx.explicit) ||
    /string|comment/i.test(syntaxTree(ctx.state).resolveInner(ctx.pos, -1).name)
  )
    return null;
  const parts = match.text.split("."),
    lib = parts.length === 2 ? parts[0] : "";
  if (lib && !Object.hasOwn(libraries, lib)) return null;
  const words = lib
    ? libraries[lib].split(" ")
    : [
        ...new Set([
          ...keywords,
          ...globals,
          ...Array.from(
            ctx.state.doc
              .toString()
              .matchAll(/\blocal\s+(?:function\s+)?(\w+)/g),
            (m) => m[1],
          ),
        ]),
      ];
  return {
    from: ctx.pos - parts.at(-1).length,
    options: words.map((label) => {
      const [params, info] =
        lib === "math"
          ? math[label].split("|")
          : label === "input"
            ? ["prompt?", "Read one line from the console"]
            : label === "print"
              ? ["...", "Write values to Output"]
              : [];
      return {
        label,
        type:
          !lib && keywords.includes(label)
            ? "keyword"
            : !lib && !globals.includes(label)
              ? "variable"
              : "function",
        detail: params ? "(" + params + ")" : "",
        info,
      };
    }),
    validFor: /^\w*$/,
  };
}
const lexer = {
  startState: () => ({ block: "", kind: "" }),
  token(s, state) {
    if (state.block) {
      if (s.skipTo(state.block[0])) {
        while (!s.eol()) {
          if (s.match(state.block)) {
            state.block = "";
            break;
          }
          s.next();
        }
      } else s.skipToEnd();
      return state.kind;
    }
    if (s.eatSpace()) return null;
    let m = s.match(/^(--)?\[(=*)\[/);
    if (m) {
      state.block = "]" + m[2] + "]";
      return (state.kind = m[1] ? "comment" : "string");
    }
    if (s.match("--")) {
      s.skipToEnd();
      return "comment";
    }
    if (
      s.match(/^(?:"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|`(?:\\.|[^`\\])*`?)/)
    )
      return "string";
    if (
      s.match(
        /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d*)?(?:e[+-]?\d+)?)/i,
      )
    )
      return "number";
    if ((m = s.match(/^[A-Za-z_]\w*/)))
      return keywords.includes(m[0])
        ? "keyword"
        : globals.includes(m[0]) || s.match(/^\s*\(/, false)
          ? "builtin"
          : /^(string|boolean|number|any|unknown|never)$/.test(m[0])
            ? "type"
            : "variable";
    s.next();
    return null;
  },
  languageData: {
    commentTokens: { line: "--" },
    closeBrackets: { brackets: ["(", "[", "{", "'", '"', "`"] },
  },
};
const lang = StreamLanguage.define(lexer);
const colors = syntaxHighlighting(
  HighlightStyle.define(
    [
      [tags.keyword, "kw"],
      [tags.string, "str"],
      [tags.number, "num"],
      [tags.comment, "comment"],
      [tags.standard(tags.name), "blue"],
      [tags.typeName, "blue"],
    ].map(([tag, c]) => ({ tag, color: "var(--" + c + ")" })),
  ),
);
function enter(v) {
  const sel = v.state.selection.main;
  if (!sel.empty || v.state.readOnly) return false;
  const pos = sel.head,
    l = v.state.doc.lineAt(pos),
    left = l.text.slice(0, pos - l.from),
    right = l.text.slice(pos - l.from);
  const base = left.match(/^\s*/)[0],
    prefix = left.trimEnd();
  if (/comment|string/i.test(syntaxTree(v.state).resolveInner(pos, -1).name))
    return false;
  const open =
    /\b(?:then|do|repeat|else)$|\bfunction\b.*\)\s*(?::\s*[\w.?]+)?$/.test(
      prefix,
    );
  const pair = ["()", "{}", "[]"].includes(prefix.slice(-1) + right[0]);
  if (!open && !pair && !base) return false;
  let insert = "\n" + base + (open || pair ? " ".repeat(prefs.indent) : ""),
    anchor = pos + insert.length;
  const next = v.state.doc.sliceString(pos, pos + 400);
  const closingLine = next.match(
    /^(?:[ \t]*\n)*([ \t]*)(?:end|until|else|elseif)\b/,
  );
  const closed =
    closingLine && (right.trim() || closingLine[1].length >= base.length);
  if (pair) insert += "\n" + base;
  else if (
    open &&
    prefs.ends &&
    !/^\s*(?:else|elseif)\b/.test(prefix) &&
    !closed
  )
    insert += "\n" + base + (/\brepeat$/.test(prefix) ? "until " : "end");
  v.dispatch({
    changes: { from: pos, insert },
    selection: { anchor },
    scrollIntoView: true,
  });
  return true;
}
class Dot extends GutterMarker {
  toDOM() {
    return el("span", "●");
  }
}
const dot = new Dot();
function point(t, n) {
  if (run?.tab === t) return;
  t.breaks = t.breaks.includes(n)
    ? t.breaks.filter((x) => x !== n)
    : [...t.breaks, n];
  view.dispatch({ effects: StateEffect.reconfigure.of(extensions(t)) });
  persist();
}
function extensions(t) {
  return [
    setup(),
    indentationGuides(prefs.guides, lexer),
    keywordHover,
    lang,
    colors,
    EditorState.tabSize.of(prefs.indent),
    indentUnit.of(" ".repeat(prefs.indent)),
    EditorState.readOnly.of(run?.tab === t),
    EditorView.editable.of(run?.tab !== t),
    prefs.wrap ? EditorView.lineWrapping : [],
    autocompletion({
      override: prefs.suggest ? [complete] : [],
      activateOnTyping: prefs.suggest,
    }),
    Prec.highest(
      keymap.of([
        { key: "Enter", run: (v) => acceptCompletion(v) || enter(v) },
        { key: "Tab", run: acceptCompletion },
        indentWithTab,
      ]),
    ),
    Prec.highest(
      gutter({
        class: "breaks",
        markers: (v) => {
          const doc = v.state.doc;
          return t.breaks
            .filter((n) => n <= doc.lines)
            .sort((a, b) => a - b)
            .map((n) => dot.range(doc.line(n).from))
            .reduce((s, r) => s.update({ add: [r] }), RangeSet.empty);
        },
        initialSpacer: () => dot,
        domEventHandlers: {
          mousedown(v, line) {
            point(t, v.state.doc.lineAt(line.from).number);
            return true;
          },
        },
      }),
    ),
    prefs.folding
      ? foldService.of((state, from, to) => {
          const l = state.doc.lineAt(from),
            indent = l.text.search(/\S/);
          if (indent < 0) return null;
          let end = to;
          for (let i = l.number + 1; i <= state.doc.lines; i++) {
            let a = state.doc.line(i);
            if (!a.text.trim()) continue;
            if (a.text.search(/\S/) <= indent) break;
            end = a.to;
          }
          return end > to ? { from: to, to: end } : null;
        })
      : [],
    prefs.types
      ? hoverTooltip((v, pos) => {
          const l = v.state.doc.lineAt(pos),
            col = pos - l.from;
          const entry = t.types?.find(
            ([n, a, b]) => n === l.number - 1 && col >= a && col < b,
          );
          if (entry)
            return {
              pos: l.from + entry[1],
              end: l.from + entry[2],
              above: true,
              create: () => ({ dom: el("div", entry[3]) }),
            };
        })
      : [],
    EditorView.decorations.of((v) =>
      run?.tab === t && frameLine > 0 && frameLine <= v.state.doc.lines
        ? Decoration.set([
            Decoration.line({ class: "paused" }).range(
              v.state.doc.line(frameLine).from,
            ),
          ])
        : Decoration.none,
    ),
    EditorView.updateListener.of((u) => {
      t.state = u.state;
      if (u.docChanged) {
        t.breaks = [
          ...new Set(
            t.breaks
              .filter((n) => n <= u.startState.doc.lines)
              .map(
                (n) =>
                  u.state.doc.lineAt(
                    u.changes.mapPos(u.startState.doc.line(n).from, 1),
                  ).number,
              ),
          ),
        ];
        t.code = u.state.doc.toString();
        t.types = [];
        renderTabs();
        check();
      }
      if (u.docChanged || u.selectionSet) {
        t.cursor = u.state.selection.main.head;
        cursor();
        persist();
      }
    }),
  ];
}
import {
  lineNumbers,
  highlightActiveLineGutter,
  highlightActiveLine,
  drawSelection,
  highlightSpecialChars,
} from "@codemirror/view";
import { history, defaultKeymap, historyKeymap } from "@codemirror/commands";
import { foldGutter, foldKeymap, bracketMatching } from "@codemirror/language";
import {
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
function setup() {
  return [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    drawSelection(),
    highlightSpecialChars(),
    history(),
    highlightSelectionMatches(),
    prefs.folding ? foldGutter() : [],
    prefs.matching ? bracketMatching() : [],
    prefs.pairs ? closeBrackets() : [],
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
    ]),
  ];
}
function cursor() {
  const p = view.state.selection.main.head,
    l = view.state.doc.lineAt(p);
  $("cursor").textContent = "Ln " + l.number + ", Col " + (p - l.from + 1);
}
function persist() {
  if (!current) return;
  const session = JSON.stringify({
    prefs,
    reference: library.state,
    height,
    collapsed,
    index: tabs.indexOf(current),
    tabs: tabs.map(({ name, path, code, saved, cursor, breaks }) => ({
      name,
      path,
      code,
      saved,
      cursor,
      breaks,
    })),
  });
  send("persist", { session, revision: ++serial });
}
function create(data = {}) {
  let n = 1;
  while (tabs.some((t) => t.name === "Script" + n + ".luau")) n++;
  const t = {
    id: ++serial,
    name: "Script" + n + ".luau",
    code: "",
    saved: "",
    cursor: 0,
    path: "",
    breaks: [],
    ...data,
  };
  tabs.push(t);
  return t;
}
function renderTabs() {
  $("tabs").replaceChildren();
  for (const t of tabs) {
    const b = el("button", "", "tab" + (t === current ? " selected" : "")),
      x = el("i", t.saved === t.code ? "×" : "•");
    b.title = t.path || t.name;
    b.append(el("b", "◇"), el("span", t.name), x);
    b.onclick = (e) => (e.target === x ? closeTab(t) : select(t));
    $("tabs").append(b);
    if (t === current)
      b.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
function select(t) {
  library.script();
  if (current && view) {
    current.scroll = view.scrollDOM.scrollTop;
    current.state = view.state;
  }
  current = t;
  if (!t.state)
    t.state = EditorState.create({
      doc: t.code,
      selection: { anchor: Math.min(t.cursor, t.code.length) },
      extensions: extensions(t),
    });
  else
    t.state = t.state.update({
      effects: StateEffect.reconfigure.of(extensions(t)),
    }).state;
  if (view) view.setState(t.state);
  else view = new EditorView({ parent: $("editor"), state: t.state });
  view.scrollDOM.scrollTop = t.scroll || 0;
  view.focus();
  cursor();
  renderTabs();
  check();
  persist();
  controls();
}
function removeTab(t) {
  tabs.splice(tabs.indexOf(t), 1);
  select(t === current ? tabs.at(-1) || create() : current);
}
function closeTab(t) {
  if (t === run?.tab) {
    log("Stop the running script before closing it.", "notice");
    return;
  }
  if (t.saved === t.code) return removeTab(t);
  closing = t;
  $("close").querySelector("p").textContent = t.name + " has unsaved edits.";
  $("close").showModal();
}
$("discard").onclick = () => {
  $("close").close();
  removeTab(closing);
  closing = null;
};
$("keep").onclick = () => {
  $("close").close();
  closing = null;
};
$("close").oncancel = () => (closing = null);
$("saveClose").onclick = () => {
  $("close").close();
  save(false, closing);
};
function save(as = false, t = current) {
  send("save", {
    path: as ? "" : t.path,
    code: t.code,
    id: t.id,
    name: t.name,
  });
}
function jump(n, t = current) {
  library.script();
  if (!tabs.includes(t)) return;
  if (current !== t) select(t);
  const p = view.state.doc.line(
    Math.max(1, Math.min(n, view.state.doc.lines)),
  ).from;
  view.dispatch({
    selection: { anchor: p },
    effects: EditorView.scrollIntoView(p, { y: "center" }),
  });
  view.focus();
}
function check() {
  clearTimeout(checkTimer);
  checking = null;
  if (!prefs.lint) {
    diagnostics({ types: [], issues: [] });
    if (!prefs.types) return;
  }
  checkTimer = setTimeout(() => {
    checking = { tab: current, code: current.code, id: ++serial };
    request("check", { check: true, code: current.code, id: checking.id });
  }, 280);
}
function diagnostics({ types, issues }) {
  const t = current,
    doc = view.state.doc;
  const pos = (row, col) => {
    const line = doc.line(Math.min(doc.lines, row + 1));
    if (!/[^\x00-\x7F]/.test(line.text))
      return Math.min(line.to, line.from + col);
    return (
      line.from +
      new TextDecoder().decode(
        new TextEncoder().encode(line.text).slice(0, col),
      ).length
    );
  };
  t.types = types
    .filter(([n]) => n < doc.lines)
    .map(([n, a, b, ty]) => {
      const line = doc.line(n + 1);
      return [n, pos(n, a) - line.from, pos(n, b) - line.from, ty];
    });
  $("issues").replaceChildren();
  const ds = (prefs.lint ? issues : []).map(([r, a, s, b, message]) => {
    const row = el("div", "Line " + (r + 1) + "   " + message, "link error");
    row.onclick = () => jump(r + 1, t);
    $("issues").append(row);
    return { from: pos(r, a), to: pos(s, b), message, severity: "error" };
  });
  $("problems").textContent = "Problems" + (ds.length ? "  " + ds.length : "");
  if (!ds.length)
    $("issues").append(
      el(
        "div",
        prefs.lint ? "No problems found." : "Diagnostics disabled.",
        "notice",
      ),
    );
  view.dispatch(setDiagnostics(view.state, ds));
}
function panel(problems = false) {
  collapsed = false;
  apply();
  $("issues").hidden = !problems;
  $("log").hidden = problems;
  $("problems").classList.toggle("selected", problems);
  $("showOutput").classList.toggle("selected", !problems);
}
$("showOutput").onclick = () => panel();
$("problems").onclick = () => panel(true);
$("clear").onclick = () => $("log").replaceChildren();
$("fold").onclick = () => {
  collapsed = !collapsed;
  apply();
  persist();
};
$("grip").onpointerdown = (e) => {
  const g = $("grip");
  g.setPointerCapture(e.pointerId);
  g.onpointermove = (a) => {
    height = Math.max(
      75,
      Math.min(innerHeight * 0.55, innerHeight - a.clientY - 25),
    );
    collapsed = false;
    apply();
  };
  g.onpointerup = () => {
    g.onpointermove = null;
    persist();
  };
};
function log(text, cls = "", line = 0, t = run?.tab || current) {
  const node = el("div", text || "\u00a0", cls);
  if (line) {
    node.classList.add("link");
    node.onclick = () => jump(line, t);
  }
  const out = $("log");
  out.append(node);
  if (out.childElementCount > prefs.output + 15) out.firstChild.remove();
  if (!out.pending) {
    out.pending = true;
    requestAnimationFrame(() => {
      out.scrollTop = out.scrollHeight;
      out.pending = false;
    });
  }
}
function request(kind, data) {
  streams[kind] = { id: data.id, chunk: "", decoder: new TextDecoder() };
  send(kind, data);
}
function format() {
  if (library.expanded) return;
  if (run?.tab === current) return;
  formatting = { tab: current, code: current.code, id: ++serial };
  request("format", {
    id: formatting.id,
    code: current.code,
    indent: prefs.indent,
  });
}
function controls() {
  const paused = run?.waiting === "paused";
  $("run").disabled = !!run && !paused;
  $("run").lastChild.textContent = paused ? "Continue" : "Run";
  $("stop").disabled = !run;
  $("debug").disabled = !!run;
  $("format").disabled = run?.tab === current;
  $("steps").hidden = !paused;
  document.querySelector("aside").hidden = !paused;
  $("prompt").hidden = run?.waiting !== "input";
  $("status").textContent = !run
    ? "Ready"
    : paused
      ? "Paused"
      : run.waiting
        ? "Waiting for input"
        : "Running";
}
function refresh() {
  view.dispatch({ effects: StateEffect.reconfigure.of(extensions(current)) });
  controls();
}
function execute(debug = false) {
  library.script();
  if (run) {
    if (run.waiting === "paused") resume("continue");
    return;
  }
  panel();
  $("log").replaceChildren();
  $("stats").textContent = "";
  run = { tab: current, id: ++serial, time: performance.now(), elapsed: 0 };
  refresh();
  request("run", {
    id: run.id,
    code: current.code,
    breaks: current.breaks,
    debug,
    memory: prefs.memory,
    output: prefs.output,
  });
}
function stop(restart = false) {
  if (!run) {
    if (restart) execute();
    return;
  }
  run.stopping = true;
  run.restart = restart;
  send("stop");
}
setInterval(() => {
  if (!run || run.waiting || run.stopping || run.done) return;
  const secs = (performance.now() - run.time + run.elapsed) / 1000;
  $("stats").textContent = secs.toFixed(1) + " s";
  if (prefs.timeout && secs >= prefs.timeout) {
    log("Execution timed out.", "error");
    stop();
  } else if (!run.warned && secs >= prefs.warning) {
    run.warned = true;
    log("Still running. Check for an infinite loop or press Stop.", "notice");
  }
}, 100);
function resume(text, fromInput = false) {
  if (!run?.waiting || (run.waiting === "input" && !fromInput)) return;
  run.waiting = null;
  run.time = performance.now();
  frameLine = 0;
  refresh();
  send("reply", { text });
}
$("prompt").onsubmit = (e) => {
  e.preventDefault();
  log("› " + $("answer").value, "notice");
  resume($("answer").value, true);
  $("answer").value = "";
  view.focus();
};
function inspect(frames) {
  $("stack").replaceChildren();
  for (const f of frames) {
    const b = el("button", f.name + "   ·   " + f.line);
    b.onclick = () => {
      for (const c of $("stack").children)
        c.classList.toggle("active", c === b);
      $("vars").replaceChildren();
      for (const [name, value] of f.vars) {
        const row = el("div");
        row.append(el("b", name + "   "), document.createTextNode(value));
        $("vars").append(row);
      }
      frameLine = f.line;
      jump(f.line, run.tab);
      refresh();
    };
    $("stack").append(b);
  }
  $("stack").firstChild?.click();
}
function event(m) {
  if (m.event === "analysis") {
    if (checking?.tab === current && checking.code === current.code)
      diagnostics(m);
    return;
  }
  if (!run || run.stopping) return;
  if (m.event === "paused" || m.event === "input") {
    library.script();
    run.elapsed += performance.now() - run.time;
    run.waiting = m.event;
    controls();
    if (m.event === "paused") {
      inspect(m.frames);
      $("stats").textContent = (m.memory / 1024).toFixed(0) + " KB";
    } else {
      panel();
      if (m.prompt) log(m.prompt);
      $("prompt").querySelector("label").textContent = "›";
      $("answer").focus();
    }
  } else if (m.event === "done") {
    run.done = true;
    const stats =
      m.ms.toFixed(2) +
      " ms  ·  " +
      (m.memory / 1048576).toFixed(2) +
      " MB peak";
    $("stats").textContent = stats;
    log(
      (m.ok ? "Finished" : "Failed") + " in " + stats,
      m.ok ? "good" : "error",
    );
  } else
    log(
      m.text,
      m.event === "print" ? "" : m.event,
      m.event === "error" ? +m.text.match(/script:(\d+)/)?.[1] : 0,
    );
}
function endRun() {
  const restart = run?.restart;
  if (run?.stopping) log("Stopped.", "notice");
  else if (!run?.done) log("Runner exited unexpectedly.", "error");
  run = null;
  frameLine = 0;
  refresh();
  view.focus();
  if (restart) execute();
}
window.receive = (m) => {
  const { kind, id } = m;
  switch (m.event) {
    case "restore": {
      let s = {};
      try {
        s = JSON.parse(m.session) || {};
      } catch {}
      Object.assign(prefs, s.prefs);
      library.restore(s.reference);
      height = s.height || height;
      collapsed = !!s.collapsed;
      apply();
      s.tabs?.forEach(create);
      select(tabs[s.index] || tabs[0] || create());
      break;
    }
    case "open":
      select(
        tabs.find((t) => t.path === m.path) ||
          create({
            path: m.path,
            name: m.path.split(/[\\/]/).pop(),
            code: m.code,
            saved: m.code,
          }),
      );
      break;
    case "saved": {
      const t = tabs.find((t) => t.id === id);
      if (!t) break;
      t.path = m.path;
      t.name = m.path.split(/[\\/]/).pop();
      t.saved = m.code;
      if (t === closing && t.code === m.code) removeTab(t);
      closing = null;
      renderTabs();
      persist();
      break;
    }
    case "cancel":
      closing = null;
      break;
    case "failure":
      if (kind === "lookup") {
        library.finish(m);
        break;
      }
      panel();
      log(m.text, "error");
      closing = null;
      if (kind === "run") endRun();
      break;
    case "data":
    case "exit": {
      const stream = streams[kind];
      if (stream?.id !== id) break;
      if (m.event === "data") {
        stream.chunk += stream.decoder.decode(
          Uint8Array.from(atob(m.bytes), (x) => x.charCodeAt(0)),
          { stream: true },
        );
        if (kind !== "format") {
          const lines = stream.chunk.split("\n");
          stream.chunk = lines.pop();
          for (const line of lines)
            if (line.trim()) {
              const data = JSON.parse(line);
              if (
                kind === "check" &&
                (checking?.id !== id || data.event !== "analysis")
              )
                continue;
              if (kind === "lookup") library.finish(data);
              else event(data);
            }
        }
      } else if (kind === "run") endRun();
      else if (kind === "lookup" && m.status) library.finish({});
      else if (kind === "format") {
        if (m.status) {
          panel();
          log(stream.chunk, "error");
        } else if (
          formatting.tab === current &&
          formatting.code === current.code &&
          run?.tab !== current
        )
          view.dispatch({
            changes: { from: 0, to: current.code.length, insert: stream.chunk },
            selection: {
              anchor: Math.min(current.cursor, stream.chunk.length),
            },
          });
      } else if (m.status && checking?.id === id)
        log("Analysis could not finish.", "notice");
      break;
    }
  }
};
const library = reference({
  editor: () => view,
  lexer,
  persist,
  send,
  lookup: (params) => request("lookup", { ...params, id: ++serial }),
});
const buttons = [
  [
    "files",
    "open",
    "Open • Ctrl/⌘ O",
    "M3 19V5h7l2 2h9v4M3 19l3-8h16l-3 8Z",
    () => send("open"),
  ],
  [
    "files",
    "save",
    "Save • Ctrl/⌘ S",
    "M4 3h13l4 4v14H4ZM8 3v6h8V3M8 21v-8h9v8",
    () => save(),
  ],
  [
    "files",
    "saveAs",
    "Save as • Ctrl/⌘ Shift S",
    "M4 19V4h12v5M8 4v5h5M10 21l1-4 8-8 3 3-8 8Z",
    () => save(true),
  ],
  [
    "play",
    "run",
    "Run • F5 or Ctrl/⌘ Enter",
    "M6 4v16l13-8Z",
    () => execute(),
    "Run",
  ],
  ["play", "stop", "Stop • Shift F5", "M5 5h14v14H5Z", () => stop(), "Stop"],
  [
    "play",
    "restart",
    "Restart • Ctrl/⌘ Shift Enter",
    "M4 10a8 8 0 1 1 1 7M4 4v6h6",
    () => stop(true),
  ],
  [
    "play",
    "debug",
    "Debug from first line • F6",
    "M8 8h8v8a4 4 0 0 1-8 0ZM9 8V6a3 3 0 0 1 6 0v2M4 7l4 4m8 0 4-4M3 14h5m8 0h5M4 21l4-4m8 0 4 4",
    () => execute(true),
    "Debug",
  ],
  [
    "steps",
    "over",
    "Step over • F10",
    "M3 13a8 8 0 0 1 16 0m-4-3 4 4 4-4M11 18h2v2h-2Z",
    () => resume("over"),
  ],
  [
    "steps",
    "into",
    "Step into • F11",
    "M12 2v12m-5-5 5 5 5-5M11 19h2v2h-2Z",
    () => resume("into"),
  ],
  [
    "steps",
    "out",
    "Step out • Shift F11",
    "M12 15V3M7 8l5-5 5 5M11 19h2v2h-2Z",
    () => resume("out"),
  ],
  [
    "options",
    "lookup",
    "Look Up Syntax • Ctrl/⌘ Shift L",
    "M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M15 15l6 6M7 10h6M10 7v6",
    library.inspect,
  ],
  [
    "options",
    "library",
    "Syntax library",
    "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
    library.toggle,
    "Library",
  ],
  [
    "options",
    "format",
    "Format • Shift Alt F",
    "M3 5h17M8 10h10M8 15h12M3 20h12",
    format,
    "Format",
  ],
  [
    "options",
    "preferences",
    "Settings • Ctrl/⌘ ,",
    "M3 6h6m4 0h8M3 12h11m4 0h3M3 18h4m4 0h10M9 4h4v4H9Zm5 6h4v4h-4Zm-7 6h4v4H7Z",
    settings,
  ],
];
for (const [group, id, title, path, fn, label] of buttons) {
  const b = el("button");
  b.title = title;
  b.id = id;
  b.setAttribute("aria-label", title.split(" •")[0]);
  b.innerHTML =
    '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="' +
    (["run", "stop"].includes(id) ? "currentColor" : "none") +
    '"><path d="' +
    path +
    '"/></svg>';
  if (label) b.append(el("span", label));
  b.onclick = fn;
  $(group).append(b);
}
$("add").onclick = () => select(create());
window.addEventListener(
  "keydown",
  (e) => {
    if (document.querySelector("dialog[open]") || !current) return;
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    const action = mod
      ? {
          n: () => $("add").click(),
          o: () => send("open"),
          s: () => save(e.shiftKey),
          w: () => (library.expanded ? library.close() : closeTab(current)),
          l: e.shiftKey ? library.inspect : null,
          ",": settings,
          enter: () => (e.shiftKey ? stop(true) : execute()),
        }[k]
      : {
          f5: () => (e.shiftKey ? stop() : execute()),
          f6: () => execute(true),
          f9: () =>
            point(current, view.state.doc.lineAt(current.cursor).number),
          f10: () => resume("over"),
          f11: () => resume(e.shiftKey ? "out" : "into"),
          f: e.altKey && e.shiftKey ? format : null,
        }[k];
    if (action) {
      e.preventDefault();
      e.stopPropagation();
      action();
    }
  },
  true,
);
if (window.webkit?.messageHandlers?.host || window.pywebview?.api) send("init");
else window.addEventListener("pywebviewready", () => send("init"));
