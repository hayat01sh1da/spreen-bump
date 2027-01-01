"""Mirrors versions into the copies written for humans."""

import re

from .registry import normalize

# Pre-releases included, so that a README that once documented `25.0b1` keeps
# following the lockfile.
_DOCUMENTED = r'\d+(?:\.\d+)*(?:\.?(?:a|b|rc|alpha|beta|dev|post)\.?\d*)?'


def mirror_manager(*, content: str, label: str, version: str) -> str:
    """Rewrites the `- <label> X.Y.Z` bullets and the `<label> X.Y.Z` inside
    a package.json description. A deliberate range such as `- pip 26.x` stays
    as it is, and so do line endings and trailing spaces."""
    content = re.sub(
        rf'^([ \t]*[-*][ \t]+{re.escape(label)}[ \t]+v?)'
        rf'{_DOCUMENTED}(?=[ \t\r]*$)',
        lambda m: m[1] + version, content, flags=re.M)
    return re.sub(
        r'^.*"description"\s*:.*$',
        lambda line: re.sub(
            rf'(\b{re.escape(label)}[ \t]+v?){_DOCUMENTED}(?![\w.]*\w)',
            lambda m: m[1] + version, line[0]),
        content, flags=re.M)


def mirror_environment(*, content: str, versions: dict[str, str]) -> str:
    """Rewrites the library bullets of the Environment sections only, because
    a library name is likelier than a package manager's to turn up in prose
    or in quoted output."""
    bullet = re.compile(
        r'^([ \t]*[-*][ \t]+([A-Za-z0-9][A-Za-z0-9._-]*)[ \t]+v?)'
        rf'{_DOCUMENTED}(?=[ \t\r]*$)')
    lines, inside = content.split('\n'), False
    for index, line in enumerate(lines):
        if re.match(r'#+ ', line):
            inside = re.match(r'#+ .*Environment\s*$', line) is not None
        elif inside:
            found = bullet.match(line)
            version = versions.get(normalize(found[2])) if found else None
            if found and version:
                lines[index] = found[1] + version + line[found.end():]
    return '\n'.join(lines)
