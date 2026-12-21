# LuauPad

A small offline desktop editor for standalone Luau. Open LuauPad.app on Apple silicon, type a script and press Command + Enter. The ZIP contains the same app for copying to another Mac. The build is locally ad hoc signed and has no Apple notarization.

```luau
local rolls = tonumber(input("How many rolls?")) or 1000
local total = 0
for i = 1, rolls do
    total += math.random(1, 6)
end
print("Average", total / rolls)
```

## Syntax library and lookup

Click the book in the toolbar to browse **76 offline topics** from first steps to intermediate programming patterns. Enter a word, function name or symbol such as `+=`, `~=` or `#` in Search. Open a topic to see the syntax, highlighted example, expected output, common mistake and practice challenge. Copy snippets into a script to try them. Hint and Solution open separately. Only the optional links to [Luau syntax](https://luau.org/syntax/), [types](https://luau.org/types/) and the [standard library](https://luau.org/library/) need a connection.

- Drag the left edge to resize the sidebar. Use ↗ to expand into a tab and ↙ to dock again. The arrows navigate your reading history.
- ☆ Save bookmarks a page. The star in the top bar filters the index. A− and A+ change the reference text size. Bookmarks, size and sidebar width persist with your session.
- Select code and right-click **Look Up Syntax**, use the magnifier or press **Command + Shift + L** on macOS or **Ctrl + Shift + L** on Windows and Linux. With no selection the shortcut and magnifier use the current line. Hover a keyword for a definition.
- Lookups parse the surrounding document locally, without running the script or sending its contents elsewhere. The results describe the selected code at lookup time. Expand Detailed breakdown for individual tokens with line numbers. Each result links to a topic. Repeat the lookup after edits.
- Analysis uses the first 4,000 tokens overlapping a selection. Unfinished code can produce approximate roles. Possible patterns use rules and can miss a pattern or suggest one the author did not intend. Coverage focuses on the topics in the library.

## Editing and debugging

Use Command on macOS or Control on Windows and Linux for the shortcuts below.

| Action | Shortcut |
| --- | --- |
| New, open, save | Mod + N, O, S |
| Save as | Mod + Shift + S |
| Close tab | Mod + W |
| Find | Mod + F |
| Settings | Mod + , |
| Format with StyLua | Shift + Alt + F |
| Run / continue | F5 or Mod + Enter |
| Restart | Mod + Shift + Enter |
| Stop | Shift + F5 |
| Pause at the start | F6 |
| Toggle a breakpoint | F9 or click to the left of a line number |
| Step over / into / out | F10 / F11 / Shift + F11 |
| Show completions | Ctrl + Space |

On Macs with media keys, hold Fn for function keys. Press Escape to dismiss suggestions. Type a function header including its parentheses and press Enter to add a matching end. Type math. to browse functions. Hover a variable for its inferred type. Diagnostics default to strict analysis. Start a script with --!nonstrict to loosen checking.

Run executes the active tab, including unsaved edits. A running tab stays read-only until execution ends. Place breakpoints on executable lines before running. While paused, select a frame to see its local variables and a short preview of table contents. The debugger operates at source-line granularity. It may skip repeated instructions on the same line. Globals, watches and expression evaluation are outside this version. A debug run is slower than a normal run.

Click a problem or runtime error to jump to the line. Drag the divider above Output to resize it. Settings include three themes, font, indentation, word wrap, typing aids and limits. Suggestions use a built-in list plus local names. Block completion and folding rely on the text and indentation.

### Indentation guides

Open Settings with Command + comma on Mac or Ctrl + comma on Windows and Linux. Choose **Indentation guides** and click **Apply**. Classic uses subtle gray lines and brightens the block containing the cursor. Color-coded uses a different color at each depth and a thicker line for the active block. Off hides the guides. The choice is saved across sessions.

Guides follow indented Luau blocks and multiline tables, including blank lines. They use the opening line's indentation and skip outdented text. Incomplete or unusually formatted code can affect matching.

## Runtime and data

The app uses Luau 0.680 with input(prompt?) added. It returns a string. Each run has a new VM, without Roblox objects, services or cross-tab imports. Use print for output. Execution time omits compilation, input waits and paused time. Peak memory measures Luau VM allocations only.

The default VM limit is 64 MB. Output defaults to 2,000 lines with a secondary 4 MiB cap and long values truncated. A reminder after 5 seconds indicates a possible loop. Automatic timeout is off until configured. Stop terminates the runner process. Limits help with accidental runaway scripts. Only run code you trust.

Session snapshots include file contents, unsaved edits, cursor positions, breakpoints, layout and settings. Save files explicitly to update the originals. Restored tabs show their snapshot, so reopen a file after external changes before saving over it. Session data is plain text in ~/Library/Application Support/LuauPad on macOS, %LOCALAPPDATA%/LuauPad on Windows or $XDG_CONFIG_HOME/LuauPad (default ~/.config/LuauPad) on Linux.

## Build from source

Build on each target platform with Python 3.10+, Node 20+ with npm, CMake 3.21+ and a C++17 toolchain. Use Xcode and Swift on macOS, Visual Studio C++ Build Tools on Windows x64, or GCC/Clang on Linux. Internet access is required at build time. CMake fetches pinned Luau and JSON sources. npm ci installs the editor and formatter.

On macOS run `python3 build.py` and open dist/LuauPad.app. The finished Mac application runs without Python or Node.

Windows x64 needs WebView2 and Python. From the source folder run

```powershell
py -m pip install pywebview==6.2.1
py build.py
py dist/LuauPad/desktop.py
```

Linux needs Python with a WebKitGTK or Qt WebEngine backend. For a Qt environment with the required desktop system libraries run

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install "pywebview[qt]==6.2.1"
python build.py
PYWEBVIEW_GUI=qt python dist/LuauPad/desktop.py
```

Windows and Linux hosts are source builds pending testing on those platforms. For runner regression tests, run `python3 test_runner.py dist/LuauPad.app/Contents/MacOS/runner` or supply the path to dist/LuauPad/runner on Linux or runner.exe on Windows.

To verify all example outputs, challenge solutions, diagnostics and lookup mappings, run `node test_reference.mjs dist/LuauPad.app/Contents/MacOS/runner` with the appropriate runner path.

## Source map

- library.json holds the reference pages. reference.js handles browsing, search and navigation. lookup.hpp uses Luau’s parser and lexer, and lookup.js maps their results to concepts and patterns.

- editor.js, guides.js, index.html and style.css implement the CodeMirror interface and the process message protocol.
- runner.cpp hosts the official Luau compiler, VM, debugger and analysis frontend. Each analysis or execution uses a new process.
- Mac.swift and desktop.py handle native windows, dialogs, storage and child processes.
- build.py, CMakeLists.txt and bundle.cjs assemble the application. Third-party notices are bundled under licenses.

## Version control

Stable releases live on `main`. Use `develop` for integration and branch from it for features. The syntax reference was developed on `feature/syntax-library`. See [CHANGELOG.md](CHANGELOG.md) for release and recovery notes.

- Show history with `git log --oneline --decorate --graph --all`.
- Compare the recovered and current releases with `git diff v1.0.0 v1.1.0`.
- Inspect the original in a separate folder with `git worktree add --detach ../LuauPad-original v1.0.0`. This leaves the current source and app in place.

The local Git bundle is a point-in-time backup. To restore it in a fresh folder, run `git clone LuauPad-history.bundle LuauPad-restored` from the folder containing the bundle. Future commits require a fresh backup.
