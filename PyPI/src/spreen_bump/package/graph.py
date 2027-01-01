"""The dependency graph of a package update."""

from collections import deque

from .entry import PackageEntry

MAX_NODES = 60

STYLES = {
    'major': 'fill:#ffebe9,stroke:#cf222e,color:#1f2328',
    'minor': 'fill:#fff8c5,stroke:#9a6700,color:#1f2328',
    'patch': 'fill:#dafbe1,stroke:#1a7f37,color:#1f2328',
    'added': 'fill:#ddf4ff,stroke:#0969da,color:#1f2328',
    'removed': 'fill:#f6f8fa,stroke:#6e7781,stroke-dasharray:4 3,'
               'color:#1f2328',
    'context': 'fill:#ffffff,stroke:#d0d7de,color:#57606a',
}

Edge = tuple[str, str]


class PackageGraph:
    """Mermaid flowchart from each declared dependency down to every updated
    library it pulls in, along the shortest path."""

    def __init__(self, *, entries: list[PackageEntry], direct: set[str],
                 requirers: dict[str, list[str]]) -> None:
        self.entries = {entry.key: entry for entry in entries}
        self.direct = direct
        self.requirers = requirers

    def render(self) -> str:
        """Empty when no updated library is transitive, or when there are too
        many."""
        edges = {edge for key in self._transitive_keys()
                 for edge in self._path_to(key)}
        keys = sorted({*self.entries, *(key for edge in edges
                                        for key in edge)})
        if not edges or len(keys) > MAX_NODES:
            return ''
        ids = {key: f'n{i}' for i, key in enumerate(keys, start=1)}
        lines = [f'{ids[key]}{self._node(key)}' for key in keys]
        lines += [f'{ids[a]} --> {ids[b]}' for a, b in sorted(edges)]
        lines += [f'classDef {name} {style}'
                  for name, style in STYLES.items()]
        return 'flowchart LR\n' + ''.join(f'  {line}\n' for line in lines)

    def _transitive_keys(self) -> list[str]:
        return [key for key, entry in self.entries.items()
                if entry.new and key != 'pip' and key not in self.direct]

    def _node(self, key: str) -> str:
        entry = self.entries.get(key)
        if entry is None:
            return f'["{key}"]:::context'
        return (f'["{entry.name}<br/>{entry.old or "none"} → '
                f'{entry.new or "none"}"]:::{entry.style}')

    def _path_to(self, key: str) -> list[Edge]:
        """Breadth first from the library up to the nearest declared one."""
        below = {key: ''}
        queue = deque([key])
        while queue:
            current = queue.popleft()
            for parent in self.requirers.get(current, []):
                if parent in below:
                    continue
                below[parent] = current
                if parent in self.direct:
                    return self._walk_down(parent, below)
                queue.append(parent)
        return [(parent, key) for parent in self.requirers.get(key, [])[:1]]

    @staticmethod
    def _walk_down(key: str, below: dict[str, str]) -> list[Edge]:
        edges = []
        while below[key]:
            edges.append((key, below[key]))
            key = below[key]
        return edges
