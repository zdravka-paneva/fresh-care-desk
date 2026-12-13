#!/usr/bin/env python3
"""Run test cases against an n8n webhook or a frontend /api route and print PASS/FAIL.

Usage:
  python3 run_cases.py cases.json --url URL [--secret-env N8N_WEBHOOK_SECRET]
                       [--status-path expense.status] [--json] [--only 1,2,15] [--timeout 90]

cases.json is a list of objects. Every key except the reserved ones is sent as a form field
(multipart), or as JSON with --json / "json": true in the case.
Reserved keys:
  id, note           label only
  file               path to a file to upload as field "file"
  expect_http        expected HTTP status (e.g. 200, 403, 422)
  expect_status      expected value at --status-path in the response body (e.g. "Approved")
  expect_code        expected body.code for errors (e.g. "UNKNOWN_EMPLOYEE")
  json               true -> send this case as application/json
The secret is read from an environment variable (never pass it on the command line).
String values like "${OWN_EMAIL}" are replaced from the environment (keeps real addresses out of the repo).
Exit code 1 if any case fails. Stdlib only.
"""
import argparse
import json
import re
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
import uuid

RESERVED = {"id", "note", "file", "expect_http", "expect_status", "expect_code", "json", "expect_db"}


def multipart(fields, file_path):
    boundary = "----caseboundary" + uuid.uuid4().hex
    parts = []
    for k, v in fields.items():
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode())
    if file_path:
        with open(file_path, "rb") as f:
            data = f.read()
        ctype = mimetypes.guess_type(file_path)[0] or "application/octet-stream"
        name = os.path.basename(file_path)
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n".encode() + data + b"\r\n")
    parts.append(f"--{boundary}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def dig(obj, path):
    for key in path.split("."):
        if not isinstance(obj, dict):
            return None
        obj = obj.get(key)
    return obj


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("cases")
    ap.add_argument("--url", required=True)
    ap.add_argument("--secret-env", help="name of the env var holding the X-Webhook-Secret value")
    ap.add_argument("--header-name", default="X-Webhook-Secret")
    ap.add_argument("--status-path", default="expense.status")
    ap.add_argument("--json", action="store_true", help="send all cases as JSON")
    ap.add_argument("--only", help="comma-separated case ids")
    ap.add_argument("--timeout", type=float, default=90)
    ap.add_argument("--pause", type=float, default=0, help="seconds to wait between cases (rate limit)")
    a = ap.parse_args()

    with open(a.cases, encoding="utf-8") as f:
        cases = json.load(f)
    if a.only:
        wanted = {s.strip() for s in a.only.split(",")}
        cases = [c for c in cases if str(c.get("id")) in wanted]

    headers = {}
    if a.secret_env:
        secret = os.environ.get(a.secret_env)
        if not secret:
            sys.exit(f"env var {a.secret_env} is empty")
        headers[a.header_name] = secret

    failed = 0
    for i, c in enumerate(cases):
        if i and a.pause:
            time.sleep(a.pause)
        # only ${NAME} placeholders are replaced (a "$" inside a test message stays as it is)
        fields = {k: (re.sub(r"\$\{(\w+)\}", lambda m: os.environ.get(m.group(1), m.group(0)), v) if isinstance(v, str) else v)
                  for k, v in c.items() if k not in RESERVED}
        missing = [k for k, v in fields.items() if isinstance(v, str) and re.search(r"\$\{\w+\}", v)]
        if missing:
            sys.exit(f"case {c.get('id')}: set the env var used in {missing}")
        as_json = a.json or c.get("json") is True
        if as_json:
            body, ctype = json.dumps(fields, ensure_ascii=False).encode(), "application/json"
        else:
            body, ctype = multipart({k: str(v) for k, v in fields.items()}, c.get("file"))
        req = urllib.request.Request(a.url, data=body, method="POST", headers={**headers, "Content-Type": ctype})
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=a.timeout) as r:
                code, raw = r.status, r.read()
        except urllib.error.HTTPError as e:
            code, raw = e.code, e.read()
        except Exception as e:  # noqa: BLE001
            code, raw = None, str(e).encode()
        dt = time.time() - t0
        try:
            data = json.loads(raw.decode("utf-8") or "null")
        except Exception:  # noqa: BLE001
            data = None

        problems = []
        if "expect_http" in c and code != c["expect_http"]:
            problems.append(f"http {code} != {c['expect_http']}")
        if "expect_status" in c:
            got = dig(data, a.status_path)
            if got != c["expect_status"]:
                problems.append(f"status {got!r} != {c['expect_status']!r}")
        if "expect_code" in c:
            got = dig(data, "code")
            if got != c["expect_code"]:
                problems.append(f"code {got!r} != {c['expect_code']!r}")
        ok = not problems
        failed += 0 if ok else 1
        reason = dig(data, a.status_path.rsplit(".", 1)[0] + ".status_reason") if "." in a.status_path else None
        label = c.get("note") or c.get("comment") or c.get("file") or ""
        print(f"{'PASS' if ok else 'FAIL'}  #{c.get('id', '?'):<4} {dt:5.1f}s  http={code}  {str(label)[:60]}")
        if reason:
            print(f"        reason: {reason}")
        for p in problems:
            print(f"        - {p}")
        if not ok and data is None:
            print(f"        body: {raw[:300]!r}")
    print(f"\n{len(cases) - failed}/{len(cases)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
