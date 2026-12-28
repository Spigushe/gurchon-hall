"""Write the release notes JSON of a deploy to standard output.

Usage: release_notes.py <org/name> <deployed tag>

Reads the public releases of the repository, without any token, and keeps the
published ones up to the deployed tag (no draft, no pre-release, 50 at most,
newest first). The document keeps the fields of the deployed release at the top
level, which shells up to v2.5.0 read, and lists every kept release, the
deployed one first, under "releases".

Any failure exits non-zero: the caller then deploys without release notes.
"""

import json
import re
import sys
import urllib.request

API_URL = "https://api.github.com/repos/{repo}/releases?per_page={size}&page={page}"
PAGE_SIZE = 100
MAX_PAGES = 10
MAX_RELEASES = 50
TAG_RE = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)$", re.IGNORECASE)


def version_of(tag):
    match = TAG_RE.match((tag or "").strip())
    return tuple(int(part) for part in match.groups()) if match else None


def fetch_page(repo, page):
    request = urllib.request.Request(
        API_URL.format(repo=repo, size=PAGE_SIZE, page=page),
        headers={"Accept": "application/vnd.github+json", "User-Agent": "release-notes"},
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)


def fetch_releases(repo):
    releases = []
    for page in range(1, MAX_PAGES + 1):
        batch = fetch_page(repo, page)
        releases.extend(batch)
        if len(batch) < PAGE_SIZE:
            break
    return releases


def entry_of(release):
    return {
        "tag": release["tag_name"],
        "name": release.get("name") or "",
        "published_at": release.get("published_at") or "",
        "body": release.get("body") or "",
    }


def build_document(releases, deployed_tag):
    deployed = version_of(deployed_tag)
    if deployed is None:
        raise ValueError(f"the deployed tag {deployed_tag!r} is not a vX.Y.Z version")
    published = {}
    for release in releases:
        version = version_of(release.get("tag_name"))
        if release.get("draft") or release.get("prerelease") or version is None:
            continue
        if version <= deployed:
            published[version] = entry_of(release)
    if deployed not in published:
        raise ValueError(f"no published release for {deployed_tag}")
    newest_first = sorted(published, reverse=True)[:MAX_RELEASES]
    kept = [published[version] for version in newest_first]
    return {**kept[0], "releases": kept}


def main(argv):
    repo, deployed_tag = argv
    json.dump(build_document(fetch_releases(repo), deployed_tag), sys.stdout, indent=2)


if __name__ == "__main__":
    main(sys.argv[1:])
