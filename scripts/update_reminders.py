#!/usr/bin/env python3
"""Validate reminders.json and drip-add new reminders from scripts/reminder_queue.json on Mondays."""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
REMINDERS_PATH = REPO_ROOT / "reminders.json"
QUEUE_PATH = REPO_ROOT / "scripts" / "reminder_queue.json"


def load_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def clean_list(items: list) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in items:
        if not isinstance(item, str):
            continue
        text = " ".join(item.split()).strip()
        if not text:
            continue
        key = text.lower()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(text)
    return cleaned


def main() -> int:
    data = load_json(REMINDERS_PATH, {})
    reminders = clean_list(data.get("reminders", []))
    if not reminders:
        print("Error: reminders.json has no valid reminders.", file=sys.stderr)
        return 1

    queue = clean_list(load_json(QUEUE_PATH, []))
    existing_keys = {r.lower() for r in reminders}
    queue = [q for q in queue if q.lower() not in existing_keys]

    now = datetime.now(timezone.utc)
    added = False

    # Drip-add 1 queued reminder every Monday (weekday == 0) so the pool grows steadily over time
    if queue and (now.weekday() == 0 or "--add-one" in sys.argv):
        next_reminder = queue.pop(0)
        reminders.append(next_reminder)
        added = True
        print(f"Added queued reminder to reminders.json ({len(reminders)} total, {len(queue)} left in queue).")
    else:
        print(f"Validated {len(reminders)} reminders ({len(queue)} queued for upcoming weekly additions).")

    updated_at = (
        now.replace(microsecond=0).isoformat()
        if added or not data.get("updatedAt")
        else data["updatedAt"]
    )

    payload = {
        "updatedAt": updated_at,
        "howToAddMore": data.get(
            "howToAddMore",
            "Add any new reminder string to the `reminders` array in this file, or place upcoming reminders in `scripts/reminder_queue.json` so the daily GitHub Actions workflow appends them automatically.",
        ),
        "reminders": reminders,
    }

    new_reminders_text = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    if not REMINDERS_PATH.exists() or REMINDERS_PATH.read_text(encoding="utf-8") != new_reminders_text:
        REMINDERS_PATH.write_text(new_reminders_text, encoding="utf-8")

    if QUEUE_PATH.exists():
        new_queue_text = json.dumps(queue, indent=2, ensure_ascii=False) + "\n"
        if QUEUE_PATH.read_text(encoding="utf-8") != new_queue_text:
            QUEUE_PATH.write_text(new_queue_text, encoding="utf-8")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
