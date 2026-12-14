import requests


def execute(p, code, data, language="python"):
    r = requests.post(
        "http://compiler:8000/execute",
        json={
            "code": code,
            "data": data,
            "language": language,
            "limit": p["time_limit"],
            "memory": p["memory_limit"],
        },
        timeout=42,
    )
    r.raise_for_status()
    return r.json()


def correct(slug, data, expected, actual):
    if slug == "two-sum":
        try:
            arr, target = data.splitlines()
            nums = list(map(int, arr.split()))
            i, j = map(int, actual.split())
            return (
                0 <= i < len(nums)
                and 0 <= j < len(nums)
                and i != j
                and nums[i] + nums[j] == int(target)
            )
        except Exception:
            return False

    def clean(x):
        return [l.rstrip() for l in x.strip().splitlines()]

    if slug in ("group-anagrams", "3sum"):
        return sorted(sorted(l.split()) for l in clean(expected)) == sorted(
            sorted(l.split()) for l in clean(actual)
        )
    return clean(expected) == clean(actual)


def evaluate(p, code, cases, language, heartbeat=lambda: None):
    results = []
    for t in cases:
        heartbeat()
        r = execute(p, code, t["input"], language)
        if (
            r["status"] == "accepted"
            and "expected_output" in t
            and not correct(p["slug"], t["input"], t["expected_output"], r["stdout"])
        ):
            r["status"] = "wrong_answer"
        if t["is_sample"]:
            r.update(input=t["input"], expected=t.get("expected_output"))
        else:
            r = {
                **{k: v for k, v in r.items() if k in ("status", "runtime", "memory")},
                "hidden": True,
            }
        results.append(r)
    return dict(
        status=next(
            (r["status"] for r in results if r["status"] != "accepted"), "accepted"
        ),
        results=results,
        runtime=max(r.get("runtime", 0) for r in results),
        memory=max(r.get("memory", 0) for r in results),
    )
