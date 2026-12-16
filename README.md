# NEXT USEFUL STEP — Official Website (`nextusefulstep.tech`)

Plain HTML, CSS, and JavaScript website for **NEXT USEFUL STEP** (`@nextusefulstep`) with zero build step and daily automated updates via GitHub Actions.

## Automated Daily Updates (`.github/workflows/update-videos.yml`)
Runs daily at **08:00 UTC** (and supports manual `workflow_dispatch`):
1. **`scripts/fetch_videos.py`** — Fetches the newest videos from the `@nextusefulstep` public YouTube RSS feed and updates `videos.json`.
2. **`scripts/update_reminders.py`** — Validates `reminders.json` and drip-adds queued reminders from `scripts/reminder_queue.json` every Monday so the Daily Reminder pool keeps growing over time.

## How Daily Reminders Work & How to Add More
- `reminders.json` holds the rotating pool of original channel reminders (65+ at launch).
- Each calendar day, `script.js` deterministically picks today's reminder by date (`dayNumber % reminders.length`), so visitors automatically see a fresh reminder every single day without repeats until the entire pool cycles.
- **To add more reminders immediately:** append new English strings to the `"reminders"` array in `reminders.json`.
- **To schedule gradual additions over time:** append new English strings to `scripts/reminder_queue.json`; the daily workflow moves one into `reminders.json` automatically every Monday.
