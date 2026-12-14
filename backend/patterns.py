"""Reviewed small faulty implementations for diagnostic replay. Only built-in fixtures run here."""

import inspect


def reused_index(s):
    a, target = s.splitlines()
    seen = {}
    for i, x in enumerate(map(int, a.split())):
        seen[x] = i
        if int(target) - x in seen:
            return f"{seen[int(target)-x]} {i}"


def adjacent_only(s):
    a = s.split()
    return str(any(x == y for x, y in zip(a, a[1:]))).lower()


def lost_counts(s):
    a, b = s.splitlines()
    return str(set(a) == set(b)).lower()


def ignores_zero(s):
    a = list(map(int, s.split()))
    return " ".join(str(0) for _ in a) if 0 in a else ""


def ordered_only(s):
    a = list(map(int, s.split()))
    return max([1] + [2 for x, y in zip(a, a[1:]) if y == x + 1])


def literal(s):
    return str(s == s[::-1]).lower()


def tallest(s):
    a = list(map(int, s.split()))
    return max(a) * (len(a) - 1)


def global_height(s):
    a = list(map(int, s.split()))
    return sum(max(a) - x for x in a)


def reverse_trade(s):
    a = list(map(int, s.split()))
    return max(a) - min(a)


def distinct(s):
    return len(set(s))


def count_only(s):
    return str(s.count("(") == s.count(")")).lower()


def skip_head(s):
    return " ".join(s.split()[:0:-1])


def wrong_base(s):
    a, b = 0, 1
    for _ in range(int(s)):
        a, b = b, a + b
    return a


def allows_empty(s):
    best = cur = 0
    for i in map(int, s.split()):
        cur = max(0, cur + i)
        best = max(best, cur)
    return best


def bit_length(s):
    return int(s).bit_length()


fixtures = {
    "two-sum": (reused_index, "4 4\n8"),
    "contains-duplicate": (adjacent_only, "7 1 7"),
    "valid-anagram": (lost_counts, "abb\naab"),
    "product-of-array-except-self": (ignores_zero, "0 5"),
    "longest-consecutive-sequence": (ordered_only, "4 2 3"),
    "valid-palindrome": (literal, "B!b"),
    "container-with-most-water": (tallest, "1 5 1"),
    "trapping-rain-water": (global_height, "3 1 2"),
    "best-time-to-buy-and-sell-stock": (reverse_trade, "8 3 1"),
    "longest-substring-without-repeating-characters": (distinct, "abbbc"),
    "valid-parentheses": (count_only, ")("),
    "reverse-linked-list": (skip_head, "1 8"),
    "climbing-stairs": (wrong_base, "6"),
    "maximum-subarray": (allows_empty, "-7 -6"),
    "number-of-1-bits": (bit_length, "16"),
}


def reviewed(slug):
    f, s = fixtures[slug]
    return f.__name__, inspect.getsource(f), s, str(f(s))
