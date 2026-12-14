"""Small regression check on labeled variants, not an estimate of real-world precision."""

from .diagnostics import *
from .patterns import reviewed

hits = 0
for slug in spec:
    label, source, s, actual = reviewed(slug)
    probe = source.replace("def " + label, "def solve") + "\nprint(solve(input()))"
    top = one(
        "SELECT category FROM patterns WHERE slug=%s AND verified ORDER BY embedding <=> %s::vector LIMIT 1",
        (slug, vector(signature(probe))),
    )
    hits += int(top["category"] == label)
print("Labeled template variants, top-1:", hits, "/", len(spec))
