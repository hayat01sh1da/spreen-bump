"""The parts of a requirements.lock an update report needs."""

import re

from .registry import normalize

_LOCKED = re.compile(r'^([A-Za-z0-9][A-Za-z0-9._-]*)==(\S+)\s*$', re.M)


class Lockfile:
    """Both tables are keyed by the normalised library name."""

    def __init__(self, content: str) -> None:
        self.names: dict[str, str] = {}
        self.versions: dict[str, str] = {}
        for name, version in _LOCKED.findall(content):
            self.names[normalize(name)] = name
            self.versions[normalize(name)] = version
