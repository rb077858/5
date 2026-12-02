#!/usr/bin/env python3
"""Move the quotes between a local quotes.json and the server (Firestore content/quotes).

The quotes are no longer in the repository (it is public): the site reads them from Firestore,
which only lets in visitors the admin allowed (see the central admin page, "אתרים").

    python3 build/sync.py pull   # server → quotes.json (before an update)
    python3 build/sync.py push   # quotes.json → server (after an update)

Needs gcloud logged in to an account with access to the luz-class project.
"""
import json, os, subprocess, sys, urllib.request

PROJECT = "luz-class"
URL = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/content/quotes"
HERE = os.path.dirname(os.path.abspath(__file__))
LOCAL = os.path.join(HERE, "..", "quotes.json")


def token():
    env = {k: v for k, v in os.environ.items() if k != "CLOUDSDK_AUTH_ACCESS_TOKEN"}
    return subprocess.check_output(["gcloud", "auth", "print-access-token"], env=env, text=True).strip()


def to_fs(v):
    if isinstance(v, bool): return {"booleanValue": v}
    if isinstance(v, int): return {"integerValue": str(v)}
    if isinstance(v, float): return {"doubleValue": v}
    if isinstance(v, str): return {"stringValue": v}
    if v is None: return {"nullValue": None}
    if isinstance(v, list): return {"arrayValue": {"values": [to_fs(x) for x in v]}}
    if isinstance(v, dict): return {"mapValue": {"fields": {k: to_fs(x) for k, x in v.items()}}}
    raise TypeError(type(v))


def from_fs(v):
    (k, x), = v.items()
    if k == "integerValue": return int(x)
    if k == "arrayValue": return [from_fs(i) for i in x.get("values", [])]
    if k == "mapValue": return {a: from_fs(b) for a, b in x.get("fields", {}).items()}
    if k == "nullValue": return None
    return x


def call(method, body=None):
    req = urllib.request.Request(URL, method=method, data=json.dumps(body).encode() if body else None, headers={
        "Authorization": "Bearer " + token(), "x-goog-user-project": PROJECT, "Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.load(r)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "push":
        data = json.load(open(LOCAL, encoding="utf-8"))
        call("PATCH", {"fields": {k: to_fs(v) for k, v in data.items()}})
        print(f"uploaded {len(data.get('quotes', []))} quotes")
    elif cmd == "pull":
        d = call("GET")
        data = {k: from_fs(v) for k, v in d.get("fields", {}).items()}
        json.dump(data, open(LOCAL, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(f"downloaded {len(data.get('quotes', []))} quotes to quotes.json")
    else:
        print(__doc__)
