import { StringStream } from "@codemirror/language";
import { Decoration, EditorView } from "@codemirror/view";

// Keep one linked block per opener, sharing parent chains between lines.
// The immutable CodeMirror document is also the cache key for cursor moves.
const cache = new WeakMap();
function indexBlocks(doc, tabSize, lexer) {
  const cached = cache.get(doc);
  if (cached?.tabSize === tabSize) return cached.rows;
  const rows = [],
    state = lexer.startState();
  let top = null;
  for (let it = doc.iterLines(), n = 1; !it.next().done; n++) {
    const stream = new StringStream(it.value, tabSize, tabSize);
    const indent = stream.indentation();
    const row = (rows[n] = {
      inside: top,
      indent: it.value.trim() ? indent : Infinity,
    });
    let first = true;
    while (!stream.eol()) {
      stream.start = stream.pos;
      const kind = lexer.token(stream, state);
      const word = stream.current();
      if (kind === "comment" || !word.trim()) continue;
      // Luau's inline if expressions have no matching end.
      if (
        (word === "if" && first) ||
        word === "function" ||
        word === "do" ||
        word === "repeat" ||
        word === "{"
      ) {
        const close = word === "{" ? "}" : word === "repeat" ? "until" : "end";
        top = {
          parent: top,
          start: n,
          end: Infinity,
          close,
          indent,
          depth: top ? top.depth + 1 : 0,
        };
      } else if (top && word === top.close) {
        top.end = n;
        top = top.parent;
      }
      first = false;
    }
    row.after = top;
  }
  cache.set(doc, { tabSize, rows });
  return rows;
}

const palette = ["--blue", "--num", "--green", "--kw", "--guide-violet"];
export function indentationGuides(mode, lexer) {
  if (mode === "Off") return [];
  return EditorView.decorations.of((view) => {
    const { doc, selection, tabSize } = view.state;
    const rows = indexBlocks(doc, tabSize, lexer);
    const n = doc.lineAt(selection.main.head).number;
    const active = rows[n].after?.start === n ? rows[n].after : rows[n].inside;
    const decorations = [];
    let last = 0;
    for (const { from, to } of view.visibleRanges) {
      const end = doc.lineAt(to).number;
      for (let i = Math.max(last + 1, doc.lineAt(from).number); i <= end; i++) {
        last = i;
        const row = rows[i],
          layers = [];
        let column = row.indent;
        for (let b = row.inside; b; b = b.parent) {
          // Never paint through code on a closing or outdented line.
          if (b.end === i || b.indent >= column) continue;
          column = b.indent;
          const color =
            mode === "Color-coded"
              ? palette[b.depth % palette.length]
              : b === active
                ? "--guide-active"
                : "--guide";
          const width = mode === "Color-coded" && b === active ? 2 : 1;
          layers.push(
            "linear-gradient(var(" +
              color +
              "),var(" +
              color +
              ")) calc(9px + " +
              column +
              "ch) 0 / " +
              width +
              "px 100% no-repeat",
          );
        }
        if (layers.length)
          decorations.push(
            Decoration.line({
              class: "guided",
              attributes: { style: "--guides:" + layers.join(",") },
            }).range(doc.line(i).from),
          );
      }
    }
    return Decoration.set(decorations);
  });
}
