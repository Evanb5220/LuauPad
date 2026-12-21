"""Windows/Linux host for the bundled LuauPad editor."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import webview

root = Path(__file__).resolve().parent
base = Path(os.getenv("LOCALAPPDATA") or os.getenv("XDG_CONFIG_HOME") or Path.home()/".config")/"LuauPad"
base.mkdir(parents=True, exist_ok=True)
session = base/"session.json"
suffix = ".exe" if sys.platform == "win32" else ""
jobs = {}
lock = threading.RLock()
last_save = -1

def emit(event, **fields):
    payload = json.dumps(dict(event=event, **fields), ensure_ascii=True)
    window.run_js(f"window.receive({payload})")

def start(kind, msg):
    fmt = kind == "format"
    cmd = [str(root/(("stylua" if fmt else "runner")+suffix))]
    if fmt:
        cmd.extend(["--syntax","Luau","--indent-type","Spaces","--indent-width",str(msg["indent"]),"-"])
    data = (msg["code"] if fmt else json.dumps(msg)+"\n").encode()
    with lock:
        if kind in jobs:
            jobs[kind].terminate()
        proc = subprocess.Popen(cmd, cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT if fmt else subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        jobs[kind] = proc
    try:
        proc.stdin.write(data)
        proc.stdin.flush()
        if kind != "run":
            proc.stdin.close()
        while chunk := proc.stdout.read1(65536):
            if jobs.get(kind) is not proc:
                return
            emit("data",kind=kind,id=msg["id"],bytes=base64.b64encode(chunk).decode())
    except BrokenPipeError:
        pass
    finally:
        status = proc.wait()
        with lock:
            active = jobs.get(kind) is proc
            if active:
                del jobs[kind]
        if active:
            emit("exit",kind=kind,id=msg["id"],status=status)

def persist(msg):
    global last_save
    with lock:
        if msg["revision"] <= last_save:
            return
        tmp = session.with_suffix(".tmp")
        tmp.write_text(msg["session"],encoding="utf-8")
        tmp.replace(session)
        last_save = msg["revision"]

class Host:
    def send(self, msg):
        op = msg["op"]
        try:
            if op == "init":
                emit("restore",session=session.read_text(encoding="utf-8") if session.exists() else "")
            elif op == "persist":
                persist(msg)
            elif op == "open":
                files = window.create_file_dialog(webview.FileDialog.OPEN,file_types=("Scripts (*.luau;*.lua;*.txt)", "All files (*.*)"))
                if files:
                    emit("open",path=files[0],code=Path(files[0]).read_text(encoding="utf-8-sig"))
            elif op == "save":
                path = msg.get("path") or window.create_file_dialog(webview.FileDialog.SAVE,save_filename=msg["name"])
                if not path:
                    emit("cancel")
                    return
                if isinstance(path,(list,tuple)):
                    path=path[0]
                Path(path).write_text(msg["code"],encoding="utf-8")
                emit("saved",id=msg["id"],path=path,code=msg["code"])
            elif op == "docs" and msg.get("topic") in ("syntax","types","library"):
                import webbrowser
                webbrowser.open("https://luau.org/"+msg["topic"]+"/")
            elif op in ("run","check","format","lookup"):
                start(op,msg)
            elif op == "reply" and "run" in jobs:
                pipe=jobs["run"].stdin
                pipe.write((msg["text"]+"\n").encode())
                pipe.flush()
            elif op == "stop" and "run" in jobs:
                jobs["run"].terminate()
        except Exception as exc:
            emit("failure",kind=op,text=str(exc))

def shutdown():
    with lock:
        for proc in jobs.values():
            if proc.poll() is None:
                proc.terminate()
    (base/"window.json").write_text(json.dumps([window.width,window.height,window.x,window.y]))

if __name__ == "__main__":
    try:
        w,h,x,y=json.loads((base/"window.json").read_text())
    except (OSError,ValueError):
        w,h,x,y=1100,730,None,None
    window=webview.create_window("LuauPad",str(root/"index.html"),js_api=Host(),
        min_size=(680,440),width=w,height=h,x=x,y=y)
    window.events.closing += shutdown
    webview.start(private_mode=True)
