"""Run from a fresh checkout with Python 3.10+, npm, CMake and C++17."""
from pathlib import Path
import subprocess as sp
import sys, shutil, os, tempfile
os.chdir(Path(__file__).resolve().parent)
mac=sys.platform=="darwin"
win=sys.platform=="win32"
stage=tempfile.TemporaryDirectory()
app=Path(stage.name)/"LuauPad.app"
dest=app/"Contents/Resources" if mac else Path("dist/LuauPad")
binary=app/"Contents/MacOS" if mac else dest
dest.mkdir(parents=True,exist_ok=True)
binary.mkdir(parents=True,exist_ok=True)
def run(*args):
    sp.run(args,check=True)
run(shutil.which("npm"),"ci")
run("cmake","-S",".","-B","build","-DCMAKE_BUILD_TYPE=Release")
run("cmake","--build","build","--target","runner","--config","Release","--parallel","4")
run("cmake","--install","build","--config","Release","--prefix",str(dest.resolve()))
run("node","bundle.cjs",str(dest))
for f in ["style.css","index.html"]:
    shutil.copyfile(f,dest/f)
name="stylua.exe" if win else "stylua"
tool=next(Path("node_modules/@johnnymorganz").glob("stylua-bin-*/"+name))
shutil.copy(tool,binary/name)
if mac:
    (dest/"runner").replace(binary/"runner")
    shutil.copyfile("Info.plist",app/"Contents/Info.plist")
    run("swiftc","-O","Mac.swift","-o",str(binary/"LuauPad"))
    run("codesign","--force","--deep","-s","-",str(app))
    run("codesign","--verify","--deep","--strict",str(app))
    target=Path("dist/LuauPad.app")
    shutil.copytree(app,target,dirs_exist_ok=True,copy_function=shutil.copy)
    app=target
else:
    shutil.copyfile("desktop.py",dest/"desktop.py")
print("Built",app if mac else dest)
