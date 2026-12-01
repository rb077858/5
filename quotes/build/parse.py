#!/usr/bin/env python3
"""Parse a WhatsApp chat export (.txt or .zip) into a list of messages.

Prints JSON lines of the messages newer than build/state.json's lastProcessed,
so the person updating quotes.json only reviews new messages.

    python3 build/parse.py <export.zip|.txt>            # new messages only
    python3 build/parse.py <export> --all               # every message
    python3 build/parse.py <export> --mark-done         # save the newest timestamp as processed

Not every message is a quote: the output is a list of candidates to review by hand.
"""
import json, re, sys, zipfile, io
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
STATE = HERE / "state.json"

# Android: 1.12.2026, 21:30 - name: text   | iOS: [1.12.2026, 21:30:15] name: text
LINE = re.compile(
    r"^\[?(\d{1,2})[./](\d{1,2})[./](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?\]?\s*(?:-\s*)?"
    r"(?P<rest>.*)$"
)
MARKS = re.compile(r"[‎‏‪-‮⁦-⁩﻿]")
SKIP = re.compile(
    r"(<המדיה הושמטה>|<Media omitted>|הודעה זו נמחקה|This message was deleted|"
    r"omitted$|הושמט$|‎?<attached:|null$|ההודעה נמחקה)", re.I)


def read_text(path):
    p = Path(path)
    if p.suffix.lower() == ".zip":
        with zipfile.ZipFile(p) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(".txt"))
            return z.read(name).decode("utf-8-sig", "replace")
    return p.read_text("utf-8-sig", "replace")


def parse(text):
    msgs = []
    for raw in text.splitlines():
        line = MARKS.sub("", raw)
        m = LINE.match(line)
        if m:
            d, mo, y, h, mi, s, ap, rest = m.groups()
            y = int(y) + (2000 if len(y) == 2 else 0)
            h = int(h)
            if ap:
                h = h % 12 + (12 if ap.lower() == "pm" else 0)
            ts = datetime(y, int(mo), int(d), h, int(mi), int(s or 0))
            if ": " in rest:
                sender, body = rest.split(": ", 1)
            else:  # system message (joined, left, changed subject...)
                sender, body = None, rest
            msgs.append({"ts": ts.isoformat(timespec="minutes"), "from": sender, "text": body})
        elif msgs:
            msgs[-1]["text"] += "\n" + line
    return [m for m in msgs if m["from"] and m["text"].strip() and not SKIP.search(m["text"].strip())]


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    msgs = parse(read_text(args[0]))
    state = json.loads(STATE.read_text()) if STATE.exists() else {}
    last = state.get("lastProcessed")
    if "--mark-done" in args:
        state["lastProcessed"] = max(m["ts"] for m in msgs) if msgs else last
        STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n")
        print("lastProcessed =", state["lastProcessed"])
        return
    if last and "--all" not in args:
        msgs = [m for m in msgs if m["ts"] > last]
    for m in msgs:
        print(json.dumps(m, ensure_ascii=False))
    print(f"# {len(msgs)} messages", file=sys.stderr)


if __name__ == "__main__":
    main()
