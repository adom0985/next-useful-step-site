#!/usr/bin/env python3
"""Fetch latest videos from the @nextusefulstep public YouTube RSS feed and write videos.json."""

from __future__ import annotations

import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

CHANNEL_HANDLE = "@nextusefulstep"
CHANNEL_URL = f"https://www.youtube.com/{CHANNEL_HANDLE}"
DEFAULT_CHANNEL_ID = "UCiL8EoaUyFEC0eYeAmGFfaQ"
MAX_VIDEOS = 12
TIMEOUT_SECONDS = 20
USER_AGENT = "Mozilla/5.0 (compatible; NextUsefulStepSiteBot/1.0)"

ATOM_NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


def resolve_channel_id(channel_url: str) -> str:
    """Resolve the UC... channel ID from the public YouTube handle page, falling back to DEFAULT_CHANNEL_ID."""
    try:
        req = urllib.request.Request(
            channel_url,
            headers={"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"},
        )
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
    except Exception:
        return DEFAULT_CHANNEL_ID

    patterns = (
        r'"externalId":"(UC[a-zA-Z0-9_-]{22})"',
        r'channel_id=(UC[a-zA-Z0-9_-]{22})',
        r'"channelId":"(UC[a-zA-Z0-9_-]{22})"',
        r'https://www\.youtube\.com/channel/(UC[a-zA-Z0-9_-]{22})',
    )
    for pattern in patterns:
        match = re.search(pattern, html)
        if match:
            return match.group(1)

    return DEFAULT_CHANNEL_ID


def clean_description(raw: str) -> str:
    """Collapse whitespace, strip trailing hashtag blocks, and trim to a clean card excerpt."""
    text = " ".join((raw or "").split())
    text = re.sub(r"(?:\s+#[\w-]+)+\s*$", "", text).strip()
    if len(text) > 150:
        text = text[:147].rsplit(" ", 1)[0].rstrip(" ,;:-") + "..."
    return text


def fetch_feed(channel_id: str) -> tuple[str, list[dict]]:
    """Fetch and parse the public YouTube Atom RSS feed for the given channel ID."""
    feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
    req = urllib.request.Request(feed_url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
        xml_bytes = resp.read()

    root = ET.fromstring(xml_bytes)
    channel_title = (root.findtext("atom:title", default="NEXT USEFUL STEP", namespaces=ATOM_NS) or "").strip()
    videos: list[dict] = []

    for entry in root.findall("atom:entry", ATOM_NS)[:MAX_VIDEOS]:
        video_id = (entry.findtext("yt:videoId", default="", namespaces=ATOM_NS) or "").strip()
        if not video_id:
            continue

        title = (entry.findtext("atom:title", default="", namespaces=ATOM_NS) or "").strip()
        published = (entry.findtext("atom:published", default="", namespaces=ATOM_NS) or "").strip()

        link_el = entry.find("atom:link[@rel='alternate']", ATOM_NS)
        if link_el is None:
            link_el = entry.find("atom:link", ATOM_NS)
        url = link_el.attrib.get("href", "").strip() if link_el is not None else ""
        if not url:
            url = f"https://www.youtube.com/watch?v={video_id}"

        thumb_el = entry.find("media:group/media:thumbnail", ATOM_NS)
        thumbnail = thumb_el.attrib.get("url", "").strip() if thumb_el is not None else ""
        if not thumbnail:
            thumbnail = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"

        raw_desc = entry.findtext("media:group/media:description", default="", namespaces=ATOM_NS) or ""
        description = clean_description(raw_desc)

        videos.append(
            {
                "id": video_id,
                "title": title,
                "url": url,
                "thumbnail": thumbnail,
                "published": published,
                "description": description,
                "isShort": "/shorts/" in url,
            }
        )

    return channel_title or "NEXT USEFUL STEP", videos


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    output_path = repo_root / "videos.json"

    channel_id = resolve_channel_id(CHANNEL_URL)
    channel_title, videos = fetch_feed(channel_id)

    if not videos:
        print("Warning: RSS feed returned 0 videos; keeping existing videos.json if present.", file=sys.stderr)
        return 1

    existing_data = None
    if output_path.exists():
        try:
            existing_data = json.loads(output_path.read_text(encoding="utf-8"))
        except Exception:
            existing_data = None

    if existing_data and existing_data.get("videos") == videos and existing_data.get("channelId") == channel_id:
        updated_at = existing_data.get("updatedAt") or datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    else:
        updated_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()

    payload = {
        "channelHandle": CHANNEL_HANDLE,
        "channelId": channel_id,
        "channelTitle": channel_title,
        "channelUrl": CHANNEL_URL,
        "feedUrl": f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}",
        "updatedAt": updated_at,
        "videos": videos,
    }

    output_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(videos)} videos for {channel_title} ({channel_id}) to {output_path.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
