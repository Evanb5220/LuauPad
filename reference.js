import entries from "./library.json";
import { symbols, analyze } from "./lookup.js";
import { StringStream, syntaxTree } from "@codemirror/language";
import { hoverTooltip } from "@codemirror/view";
const pages = new Map(entries.map((p) => [p.id, p]));
const groups = [...new Set(entries.map((p) => p.section))];
const $ = (id) => document.getElementById(id);
function el(tag, text = "", cls = "") {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
}
function button(text, fn, title = text, cls = "") {
  const b = el("button", text, cls);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.onclick = fn;
  return b;
}
const keywordTips = new Map(
  Object.entries({
    local: "Declare a name in the current scope.",
    function: "Define a function. Its body runs when called.",
    for: "Loop over a numeric range or iterator.",
    do: "Start a block of statements.",
    end: "Close a function, loop or conditional block.",
    in: "Separate loop variables from the values to iterate over.",
    then: "Start the branch for a true condition.",
    else: "Run the fallback branch.",
    elseif: "Try another condition if earlier tests failed.",
    until: "Stop a repeat loop when this condition is true.",
    and: "Return the left value if falsey, otherwise the right.",
    or: "Return the left value if truthy, otherwise the right.",
    not: "Reverse the truthiness of a value.",
    export: "Make a type available to importing modules.",
    type: "Define a type alias, or call type(value) to inspect a value.",
  }),
);
export const keywordHover = hoverTooltip((v, pos) => {
  const word = v.state.wordAt(pos);
  if (!word) return null;
  const key = v.state.sliceDoc(word.from, word.to);
  if (
    !/keyword/i.test(syntaxTree(v.state).resolveInner(word.from, 1).name) &&
    key !== "type"
  )
    return null;
  if (
    /comment|string/i.test(syntaxTree(v.state).resolveInner(word.from, 1).name)
  )
    return null;
  const tip = keywordTips.get(key) || pages.get(symbols.get(key))?.brief;
  if (tip)
    return {
      from: word.from,
      pos: word.from,
      end: word.to,
      above: true,
      create: () => ({ dom: el("div", key + " — " + tip, "keywordTip") }),
    };
});
export function reference({ editor, lexer, persist, send, lookup }) {
  let saved = { marks: [], size: 14, width: 375 },
    mode = "closed",
    trail = [{}],
    at = 0,
    bookmarks = false;
  const root = el("div", "", "reference"),
    rail = el("div", "", "refRail"),
    body = el("div", "", "refBody"),
    list = el("div", "", "refList"),
    article = el("article"),
    tools = el("div", "", "refTools"),
    resize = el("div", "", "refResize"),
    search = el("input"),
    menu = el("div", "", "lookupMenu"),
    tab = button(
      "Syntax library",
      () => show("expanded"),
      "Syntax library",
      "tab refTab",
    );
  const page = () => trail[at];
  root.hidden = tab.hidden = menu.hidden = true;
  document.querySelector("main").append(root);
  $("add").after(tab);
  document.body.append(menu);
  root.append(resize, tools, body);
  body.append(rail, article);
  const close = () => {
    show("closed");
    editor()?.focus();
  };
  const tabClose = el("i", "×");
  tabClose.onclick = (e) => {
    e.stopPropagation();
    close();
  };
  tab.append(tabClose);
  const back = button("←", () => move(-1), "Back"),
    forward = button("→", () => move(1), "Forward"),
    home = button(
      "Browse",
      () => {
        search.value = "";
        bookmarks = false;
        go({});
        search.focus();
      },
      "Browse all concepts",
    ),
    star = button(
      "☆",
      () => {
        bookmarks = !bookmarks;
        search.value = "";
        if (mode === "side" && page().id) go({});
        else renderList();
        if (mode === "side" && page().result) go({});
      },
      "Show bookmarks",
    ),
    expand = button(
      "↗",
      () => show(mode === "side" ? "expanded" : "side"),
      "Expand to tab",
    );
  tools.append(
    back,
    forward,
    home,
    star,
    el("div", "", "refSpace"),
    button("A−", () => size(-1), "Decrease text size"),
    button("A+", () => size(1), "Increase text size"),
    expand,
    button("×", close, "Close reference"),
  );
  search.type = "search";
  search.placeholder = "Search words or symbols, e.g. +=";
  search.setAttribute("aria-label", "Search syntax library");
  search.oninput = renderList;
  search.onkeydown = (e) => {
    if (e.key === "Enter") list.querySelector("button")?.click();
  };
  const heading = el("div", "", "refHeading");
  heading.append(
    el("b", "Syntax library"),
    el("span", String(entries.length) + " topics"),
  );
  rail.append(heading, search, list);
  function apply() {
    root.style.setProperty("--reading", saved.size + "px");
    root.style.setProperty("--shelf", saved.width + "px");
  }
  function size(step) {
    saved.size = Math.max(12, Math.min(24, saved.size + step));
    apply();
    persist();
  }
  resize.onpointerdown = (e) => {
    resize.setPointerCapture(e.pointerId);
    resize.onpointermove = (ev) => {
      saved.width = Math.max(305, Math.min(760, innerWidth - ev.clientX));
      apply();
    };
    resize.onlostpointercapture = () => {
      resize.onpointermove = null;
      persist();
    };
  };
  function show(next) {
    if (mode === "expanded" || mode === "side") remember();
    const old = mode;
    mode = next;
    root.hidden = next === "closed";
    root.classList.toggle("wide", next === "expanded");
    document.body.classList.toggle("reading", next === "expanded");
    if (next === "expanded") tab.hidden = false;
    if (next !== "expanded" && next !== "background") tab.hidden = true;
    tab.classList.toggle("selected", next === "expanded");
    expand.textContent = next === "expanded" ? "↙" : "↗";
    expand.title = next === "expanded" ? "Dock in sidebar" : "Expand to tab";
    expand.setAttribute("aria-label", expand.title);
    $("library").classList.toggle("active", !root.hidden);
    if (next === "background") {
      root.hidden = true;
      return;
    }
    if (next === "closed") return;
    if (old === "closed") render();
    else {
      layout();
      article.scrollTop = page().scroll || 0;
      list.scrollTop = page().position || 0;
    }
    editor()?.requestMeasure();
  }
  function layout() {
    const wide = mode === "expanded",
      reading = !!(page().id || page().result);
    rail.hidden = !wide && reading;
    article.hidden = !wide && !reading;
    back.disabled = at === 0;
    forward.disabled = at === trail.length - 1;
  }
  function move(offset) {
    if (!trail[at + offset]) return;
    remember();
    at += offset;
    render();
  }
  function remember() {
    Object.assign(page(), {
      scroll: article.scrollTop,
      position: list.scrollTop,
      open: [...article.querySelectorAll("details")].map((d) => d.open),
    });
  }
  function go(state) {
    remember();
    trail.splice(at + 1);
    trail.push(state);
    if (trail.length > 50) trail.shift();
    at = trail.length - 1;
    render();
  }
  const link = (id, label = pages.get(id).title) =>
    button(label, () => go({ id }), pages.get(id).title, "refLink");
  function renderList() {
    const q = search.value.trim().toLowerCase().replace(/\(\)$/, ""),
      exact = symbols.get(q);
    star.textContent = bookmarks ? "★" : "☆";
    star.classList.toggle("active", bookmarks);
    star.setAttribute("aria-pressed", String(bookmarks));
    list.replaceChildren();
    const matches = entries.filter((p) => {
      if (bookmarks && !saved.marks.includes(p.id)) return false;
      if (!q || p.id === exact) return true;
      if (!/[a-z0-9]/.test(q)) return !exact && p.syntax.includes(q);
      return [p.title, p.id, p.section, p.syntax, p.brief, p.technical]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
    if (exact && matches.some((p) => p.id === exact) && matches.length > 1) {
      list.append(el("div", "Best match", "refGroup"), link(exact));
    }
    if (!matches.length)
      list.append(
        el(
          "p",
          bookmarks
            ? "No matching bookmarks. Use ☆ on a page to save it."
            : "No results. Try a keyword, function name or operator.",
          "refDim",
        ),
      );
    for (const section of groups) {
      const items = matches.filter(
        (p) =>
          p.section === section && (matches.length === 1 || p.id !== exact),
      );
      if (!items.length) continue;
      const heading = el(
        "div",
        String(groups.indexOf(section) + 1).padStart(2, "0") + "   " + section,
        "refGroup",
      );
      list.append(heading);
      for (const p of items) {
        const b = link(
          p.id,
          (saved.marks.includes(p.id) ? "★  " : "") + p.title,
        );
        b.classList.toggle("chosen", p.id === page().id);
        list.append(b);
      }
    }
  }
  function code(text, title, copy = true) {
    const box = el("div", "", "refCode"),
      pre = el("pre"),
      bar = el("div", "", "refCodeBar");
    bar.append(el("span", title));
    if (copy) {
      const b = button("Copy", async () => {
        try {
          await navigator.clipboard.writeText(text);
          b.textContent = "Copied";
        } catch {
          const area = el("textarea");
          area.value = text;
          area.style.position = "fixed";
          area.style.left = "-9999px";
          document.body.append(area);
          area.select();
          const ok = document.execCommand("copy");
          area.remove();
          b.textContent = ok ? "Copied" : "Select to copy";
        }
        setTimeout(() => (b.textContent = "Copy"), 1400);
      });
      bar.append(b);
    }
    const state = lexer.startState();
    if (!copy) pre.textContent = text;
    else
      text.split("\n").forEach((line, i) => {
        if (i) pre.append("\n");
        const stream = new StringStream(line, 4, 4);
        while (!stream.eol()) {
          stream.start = stream.pos;
          const kind = lexer.token(stream, state);
          pre.append(el("span", stream.current(), "ref-" + kind));
        }
      });
    box.append(bar, pre);
    return box;
  }
  function fold(label, content) {
    const d = el("details");
    d.append(el("summary", label), content);
    return d;
  }
  function entry(p) {
    const meta = el("div", "", "refMeta"),
      marked = saved.marks.includes(p.id);
    const bookmark = button(
      marked ? "★ Saved" : "☆ Save",
      () => {
        saved.marks = markToggle(p.id);
        persist();
        remember();
        render();
      },
      marked ? "Remove bookmark" : "Bookmark concept",
    );
    meta.append(
      el(
        "span",
        (groups.indexOf(p.section) < 4 ? "Beginner" : "Intermediate") +
          "  /  " +
          p.section,
      ),
      bookmark,
    );
    const related = el("div", "", "refRelated");
    for (const id of p.related) related.append(link(id));
    const topic = [
      "annotations",
      "optional",
      "alias",
      "union",
      "cast",
    ].includes(p.id)
      ? "types"
      : ["Standard library", "Strings and conversion"].includes(p.section) ||
          ["print", "typefn", "pairs", "assert", "error", "pcall"].includes(
            p.id,
          )
        ? "library"
        : "syntax";
    article.append(
      meta,
      el("h1", p.title),
      el("p", p.brief, "refLead"),
      el("p", p.technical),
      code(p.syntax, "Syntax"),
      code(p.example, "Example"),
      code(p.output, "Expected output", false),
      el("h4", "Common mistake"),
      el("p", p.pitfall),
      el("h4", "Practice challenge"),
      el("p", p.challenge),
      fold("Hint", el("p", p.hint)),
      fold("Solution", code(p.solution, "One solution")),
      el("h4", "Related concepts"),
      related,
      button(
        "Official Luau documentation ↗",
        () => send("docs", { topic }),
        "Open luau.org in your browser",
        "refDocs",
      ),
    );
  }
  function markToggle(id) {
    return saved.marks.includes(id)
      ? saved.marks.filter((x) => x !== id)
      : [...saved.marks, id];
  }
  function results(r) {
    article.append(el("div", r.source, "refMeta"), el("h1", "Syntax lookup"));
    if (r.error) {
      article.append(el("p", r.error));
      return;
    }
    if (r.partial)
      article.append(
        el(
          "p",
          "The script has syntax errors. Some roles may be approximate.",
          "refDim",
        ),
      );
    if (r.truncated)
      article.append(
        el(
          "p",
          "Showing the first 4,000 tokens. Select a smaller range for the rest.",
          "refDim",
        ),
      );
    for (const [title, items] of [
      ["Detected concepts", r.concepts],
      ["Possible patterns", r.patterns],
    ]) {
      if (!items.length) continue;
      article.append(el("h4", title));
      for (const id of items) {
        const p = pages.get(id),
          b = link(id);
        b.append(el("small", p.brief));
        article.append(b);
      }
    }
    if (!r.details.length) {
      article.append(
        el("p", "Select a line with code or a comment to look up its syntax."),
      );
      return;
    }
    const details = el("div", "", "refTokens");
    let line = 0;
    for (const t of r.details) {
      if (line !== t.line) {
        line = t.line;
        details.append(el("h4", "Line " + line));
      }
      const b = link(t.id, t.label || pages.get(t.id).title);
      b.prepend(el("code", t.w));
      details.append(b);
    }
    article.append(
      fold("Detailed breakdown · " + r.details.length + " tokens", details),
    );
  }
  function render() {
    renderList();
    layout();
    article.replaceChildren();
    const p = page();
    if (p.id) entry(pages.get(p.id));
    else if (p.result) results(p.result);
    else
      article.append(
        el("div", "LuauPad   /   Reference", "refMeta"),
        el("h1", "Syntax library"),
        el(
          "p",
          "Choose a topic or search for a symbol like +=. Select code in a script and right-click to look up its syntax.",
          "refLead",
        ),
        el("h4", "Start here"),
        link("local"),
        link("function"),
        link("iteration"),
        link("accumulator"),
      );
    article
      .querySelectorAll("details")
      .forEach((d, i) => (d.open = !!p.open?.[i]));
    list.scrollTop = p.position || 0;
    article.scrollTop = p.scroll || 0;
  }
  let source = "",
    pending;
  function inspect() {
    const v = editor(),
      { doc, selection } = v.state,
      s = selection.main,
      l = doc.lineAt(s.from);
    const from = s.empty ? l.from : s.from,
      to = s.empty ? l.to : s.to;
    const last = doc.lineAt(Math.max(from, to - 1)).number;
    source =
      document.querySelector(".tab.selected span")?.textContent || "Script";
    source +=
      "  /  " +
      (last === l.number ? "Line " + last : "Lines " + l.number + "–" + last);
    const enc = new TextEncoder(),
      a = enc.encode(doc.sliceString(0, from)).length;
    if (pending)
      pending.result.error = "Selection superseded. Look up the code again.";
    show("side");
    pending = { result: { source, error: "Reading selection…" } };
    go(pending);
    lookup({
      code: doc.toString(),
      from: a,
      to: a + enc.encode(doc.sliceString(from, to)).length,
    });
  }
  function finish(m) {
    const result =
      m.event === "lookup"
        ? {
            ...analyze(m.tokens),
            partial: m.partial,
            truncated: m.truncated,
            source,
          }
        : {
            source,
            error:
              m.text || "Lookup could not finish. Try a smaller selection.",
          };
    const found = pending;
    pending = null;
    if (found) {
      found.result = result;
      if (found === page()) render();
    }
  }
  const dismiss = () => (menu.hidden = true);
  menu.append(
    button("Look Up Syntax", () => {
      dismiss();
      inspect();
    }),
    button("Copy", () => {
      dismiss();
      editor().focus();
      document.execCommand("copy");
    }),
  );
  $("editor").addEventListener(
    "contextmenu",
    (e) => {
      if (editor().state.selection.main.empty) return;
      e.preventDefault();
      menu.hidden = false;
      menu.style.left =
        Math.min(e.clientX, innerWidth - menu.offsetWidth - 5) + "px";
      menu.style.top =
        Math.min(e.clientY, innerHeight - menu.offsetHeight - 5) + "px";
    },
    true,
  );
  menu.onmousedown = (e) => e.preventDefault();
  document.addEventListener("pointerdown", (e) => {
    if (!menu.contains(e.target)) dismiss();
  });
  window.addEventListener("blur", dismiss);
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!menu.hidden) dismiss();
      else if (root.contains(e.target)) close();
    }
  });
  return {
    inspect,
    finish,
    close,
    get expanded() {
      return mode === "expanded";
    },
    get state() {
      return saved;
    },
    restore(s) {
      if (s) Object.assign(saved, s);
      apply();
    },
    toggle() {
      if (!root.hidden) close();
      else {
        show("side");
        if (!rail.hidden) search.focus();
      }
    },
    script() {
      if (mode === "expanded") show("background");
    },
  };
}
