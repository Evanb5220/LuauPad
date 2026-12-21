"""Standalone regression checks against a built LuauPad runner."""
import json
import subprocess
import sys
from pathlib import Path

runner = Path(sys.argv[1]).resolve()

def events(code, replies=(), **settings):
    request = json.dumps(dict(code=code, **settings))
    result = subprocess.run([runner], input="\n".join([request, *replies, ""]),
                            text=True, capture_output=True, check=True, timeout=5)
    return [json.loads(line) for line in result.stdout.splitlines()]

basic = events("local total: number = 0\nfor i=1,100 do total += i end\nprint(total)")
assert basic[0]["text"] == "5050" and basic[-1]["ok"]
assert basic[-1]["memory"] > 0 and basic[-1]["ms"] >= 0
bad = events("local x: number = 'no'", check=True)
assert bad[0]["issues"][0][0] == 0
typed = events("local x = 4\nprint(x)", check=True)
assert any(item[3] == "number" for item in typed[0]["types"])
assert events("local =", check=True)[0]["issues"]
assert events("print(input('Name?'))", ["Luna"])[1]["text"] == "Luna"
assert events("error('oops')")[0]["event"] == "error"
assert "memory" in events("local x=table.create(9999999)", memory=4)[0]["text"]
limited = events("for i=1,1000 do print(i) end", output=10)
assert len(limited) == 12 and limited[-2]["event"] == "notice"
trace = events("local function add(x)\n return x+1\nend\nlocal n=6\nprint(add(n))",
               ["into", "out", "continue"], breaks=[5])
assert [e["line"] for e in trace[:3]] == [5, 2, 5]
assert ["x","6"] in trace[1]["frames"][0]["vars"] and trace[3]["text"] == "7"
steps = events("local n=1\nn+=2\nprint(n)", ["over","continue"],debug=True)
assert steps[1]["line"] == 2 and steps[2]["text"] == "3"
print("Runner checks passed")
