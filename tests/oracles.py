from backend.diagnostics import *

n = 0
for p in json.loads(Path("db/problems.json").read_text()):
    if p["slug"] not in spec:
        continue
    for t in p["test_cases"]:
        a = reference(p["slug"], t["input"])
        assert correct(p["slug"], t["input"], t["expected_output"], a), p["slug"]
        n += 1
print(len(spec), "oracles;", n, "cases verified")
