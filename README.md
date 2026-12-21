# LuauPad

**[v1.2.0](CHANGELOG.md) · Standalone Luau editor and debugger · [MIT](LICENSE)**

LuauPad is a lightweight desktop app for practicing, running and debugging Luau without launching Roblox Studio. Write a few lines, set a breakpoint, or highlight unfamiliar syntax and look it up alongside your code.

## [Download LuauPad v1.2.0 for macOS ↓](https://github.com/Evanb5220/LuauPad/releases/download/v1.2.0/LuauPad-v1.2.0-macOS-arm64.zip)

**Apple silicon (M-series) · macOS 26 or later · 4.8 MB ZIP**

[Release notes and SHA-256 checksum](https://github.com/Evanb5220/LuauPad/releases/tag/v1.2.0) · [Build from source](#build-from-source)

### Install on Mac

1. Download the ZIP above. If your browser hasn’t already extracted it, double-click the ZIP in Downloads.
2. Drag **LuauPad.app** into **Applications**.
3. Open LuauPad from Applications. The app includes the Luau runtime and StyLua, so you can start coding immediately.

### If macOS blocks the first launch

This build is ad hoc signed and hasn’t been notarized by Apple. If macOS says it can’t verify LuauPad, proceed only if you downloaded it from this repository and trust the app.

1. Dismiss the warning after trying to open LuauPad.
2. Go to **System Settings → Privacy & Security** and scroll down to **Security**.
3. Find the message about LuauPad, click **Open Anyway**, and confirm with **Open** when prompted.

This creates an exception for LuauPad only. If macOS says the app is damaged or will harm your Mac, stop and don’t open it. See [Apple’s guide to opening downloaded apps](https://support.apple.com/en-us/102445).

## About LuauPad

The compiler, debugger and reference library work offline. Autocomplete suggests names and signatures and closes brackets and blocks. It never generates code with AI.

**Scope** — LuauPad runs standalone Luau. Roblox engine objects and services such as `Instance`, `game` and `Workspace` are unavailable.

![LuauPad showing a selected summation function and its detected syntax in the sidebar](docs/images/syntax-lookup.png)

## Try it

Open a script tab and run this example with **F5** or **Command/Ctrl + Enter**.

```luau
local function sum(nums: {number}): number
    local total = 0
    for _, value in nums do
        total += value
    end
    return total
end

print(sum({1, 2, 3, 4, 5, 6})) -- 21
```

Click the gutter beside `total += value` and run again. Step through the loop to see how `total` changes. Select the function, right-click and choose **Look Up Syntax** to explore iteration, compound assignment and the accumulator pattern.

## Features

- **Edit** with CodeMirror 6, syntax highlighting, three themes, automatic indentation, bracket pairing, matching `end` insertion, code folding and StyLua formatting. Choose classic, color-coded or hidden indentation guides.
- **Check code** as you type with live diagnostics, inferred types on hover and keyword definitions. Switch between tabs and restore unsaved edits, cursor positions and breakpoints when you reopen the app.
- **Run** the active tab in a separate process using the official Luau compiler and VM. The interactive console adds `input(prompt?)`, which reads a line and returns a string. Try `print("Hello", input("Your name?"))`.
- **Debug** with breakpoints, step into, step over, step out, local variable inspection and a call stack. Monitor execution time and peak VM memory. Set a timeout, memory and output limits, and a reminder for possible infinite loops.
- **Learn** with a 76-page Syntax Library and in-code syntax lookup. Browse by difficulty, search by word or symbol, bookmark pages and reveal practice hints and solutions separately.

## Syntax Library

Open the book icon to dock the library beside your code or expand it into a tab. Each topic includes an explanation, syntax template, copyable example, expected output, common mistake, related topics, a practice challenge and a link to the official documentation.

![Expanded Syntax Library with the accumulator example and expected output of 21](docs/images/syntax-library.png)

Look Up Syntax uses Luau’s parser to read the surrounding script and explain the selected tokens by line. With no selection, use the magnifier or keyboard shortcut to inspect the current line. The lookup does not execute your code. Pattern recognition uses local rules. Only the optional external documentation links require internet access.

## Platform status

| Platform | Status |
| --- | --- |
| macOS on Apple silicon | Built and tested. Local builds are ad hoc signed and have no Apple notarization. |
| Windows x64 | Python host source included. Build and runtime need Windows testing. |
| Linux | Python host source included. Build and runtime need Linux testing. |

## Build from source

Run these commands from the repository root. Use Python 3.10+, Node.js 20+ with npm, CMake 3.21+ and a C++17 toolchain. A first build needs network access. The [build script](build.py) runs `npm ci`, builds the runner with CMake, bundles the editor with esbuild and copies StyLua. [CMake](CMakeLists.txt) checks the downloaded Luau and JSON sources against pinned hashes.

### macOS

Install Xcode with Swift and the command-line tools, then run

```sh
python3 build.py
open dist/LuauPad.app
```

The resulting app runs without Python or Node.js installed.

### Windows and Linux

These steps follow the build script and are **pending platform verification**. Build on the target OS. The packaged Python host requires Python and pywebview at runtime.

For Windows x64, use Visual Studio C++ Build Tools and WebView2. In PowerShell, run

```powershell
py -m pip install pywebview==6.2.1
py build.py
py dist/LuauPad/desktop.py
```

For Linux, use GCC or Clang. This example assumes a Qt-capable desktop. The system packages for Qt WebEngine depend on your distribution.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install "pywebview[qt]==6.2.1"
python build.py
PYWEBVIEW_GUI=qt python dist/LuauPad/desktop.py
```

### Tests

After building on macOS, run

```sh
python3 test_runner.py dist/LuauPad.app/Contents/MacOS/runner
node test_reference.mjs dist/LuauPad.app/Contents/MacOS/runner
```

The first suite exercises execution, input, errors, limits and debugging. The second checks reference examples, outputs, solutions, diagnostics and selection lookup. For other platforms, the runner path is `dist/LuauPad/runner` on Linux or `dist/LuauPad/runner.exe` on Windows.

## Architecture

| Component | Implementation |
| --- | --- |
| Editor | JavaScript, HTML and CSS with CodeMirror 6. [editor.js](editor.js) manages tabs, commands and runtime messages. |
| Compiler, analysis and debugging | [runner.cpp](runner.cpp) embeds the official Luau 0.680 compiler, VM and type checker. Execution and analysis run in separate child processes. |
| Syntax reference | [lookup.hpp](lookup.hpp) uses the C++ parser and lexer. [lookup.js](lookup.js) maps results to concepts and possible patterns. [reference.js](reference.js) displays the [structured JSON pages](library.json). |
| Desktop hosts | [Swift and WebKit](Mac.swift) on macOS and [Python and pywebview](desktop.py) on Windows and Linux handle windows, file dialogs, sessions and child processes. |
| Tooling | StyLua for formatting, CMake for C++, npm and esbuild for the editor, Git for version history. |

## Shortcuts

Use Command on macOS or Ctrl on Windows and Linux for Mod. On Macs with media keys, hold Fn for function keys.

| Action | Shortcut |
| --- | --- |
| New, open, save | Mod + N, O, S |
| Save as / close tab | Mod + Shift + S / Mod + W |
| Find / settings | Mod + F / Mod + , |
| Look Up Syntax | Mod + Shift + L |
| Format | Shift + Alt + F |
| Run / continue | F5 or Mod + Enter |
| Restart / stop | Mod + Shift + Enter / Shift + F5 |
| Pause at the start | F6 |
| Toggle breakpoint | F9 |
| Step over / into / out | F10 / F11 / Shift + F11 |
| Show completions | Ctrl + Space |

## Known limitations and local data

- Each run starts a fresh VM. Scripts cannot import other tabs. Only run code you trust. The execution controls help with runaway scripts but do not guarantee isolation from hostile code.
- The VM memory limit defaults to 64 MB. Output defaults to 2,000 lines with a secondary 4 MiB cap. The five-second reminder does not stop execution. Automatic timeout is off by default.
- Time excludes compilation, input waits and pauses. Memory reports VM allocations only. The line-based debugger can skip repeated instructions on a single line and shows local variables with short table previews.
- Lookup covers the first 4,000 tokens in a selection. Incomplete code can affect matching. Pattern suggestions can be wrong. Indentation guides and folding depend on source layout.
- Session snapshots store plain-text file contents, paths and unsaved edits. Save explicitly to update the original file. Check for external changes before saving a restored tab.

| Platform | Session directory |
| --- | --- |
| macOS | `~/Library/Application Support/LuauPad` |
| Windows | `%LOCALAPPDATA%/LuauPad` |
| Linux | `$XDG_CONFIG_HOME/LuauPad` or `~/.config/LuauPad` |

## Development and roadmap

I designed and directed LuauPad as a personal tool for learning to program independently. I used Codex for implementation help, including writing code and tests.

The stable branch is `main`. See the [changelog](CHANGELOG.md) for version history and how the first two snapshots were recovered. Next priorities are testing the Windows and Linux builds and documenting platform prerequisites. Possible improvements include automated cross-platform build checks, richer variable inspection and broader pattern coverage.

## License

LuauPad is available under the [MIT License](LICENSE). Dependencies retain their own licenses. See [third-party notices](THIRD_PARTY.txt) and the license files included by the build.
