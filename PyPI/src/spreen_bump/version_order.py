"""Orders versions the way pip does."""

import re

# Ranks of the parts of a version: 1.0.dev1 < 1.0a1 < 1.0 < 1.0.post1 < 1.0.1.
_DEV, _PRE, _END, _POST, _NUMBER = range(5)

STABLE = re.compile(r'\d+(?:\.\d+)*')


def sort_key(version: str) -> list[tuple[int, int, str]]:
    key: list[tuple[int, int, str]] = []
    for part in re.findall(r'\d+|[A-Za-z]+', version):
        if part.isdigit():
            key.append((_NUMBER, int(part), ''))
        else:
            word = part.lower()
            rank = {'dev': _DEV, 'post': _POST}.get(word, _PRE)
            key.append((rank, 0, word))
    key.append((_END, 0, ''))
    return key


def is_stable(version: str) -> bool:
    return STABLE.fullmatch(version) is not None
