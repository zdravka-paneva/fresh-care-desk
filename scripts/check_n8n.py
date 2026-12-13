#!/usr/bin/env python3
"""Check n8n workflow JSON exports and print a map of each workflow.

Usage:
  python3 check_n8n.py <file-or-folder> [...] [--code] [--quiet]

  --code   also print the JavaScript of every Code node
  --quiet  print only findings, not the node map

Exit code 1 if any ERROR was found.
Checks: JSON shape, duplicate names, dangling connections, $('Node') references to
missing nodes, webhook auth / response mode, LLM temperature, output parser and model
wiring, unconnected error outputs, orphan nodes, hard-coded secrets.
"""
import json
import os
import re
import sys

SECRET_PATTERNS = [
    (r"sb_secret_[A-Za-z0-9_\-]{10,}", "Supabase secret key"),
    (r"eyJhbGciOi[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}", "JWT (service_role / anon key?)"),
    (r"AIza[0-9A-Za-z_\-]{30,}", "Google API key"),
    (r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{20,}", "OpenAI/Anthropic key"),
    (r"\bghp_[A-Za-z0-9]{30,}", "GitHub token"),
    (r"\bxox[abp]-[A-Za-z0-9\-]{10,}", "Slack token"),
    (r"Bearer\s+[A-Za-z0-9_\-\.]{30,}", "hard-coded Bearer token"),
    (r"postgres(?:ql)?://[^:\s]+:[^@\s]{6,}@", "connection string with password"),
]
TRIGGER_HINTS = ("trigger", "webhook", "errorTrigger", "manualTrigger", "scheduleTrigger", "chatTrigger", "formTrigger")
AI_SUBNODE_HINTS = ("lmChat", "lmOpenAi", "outputParser", "memory", "embeddings", "documentDefaultDataLoader",
                    "textSplitter", "toolCode", "toolHttpRequest", "toolWorkflow", "Tool", "vectorStore", "reranker")
LLM_ROOT_HINTS = ("chainLlm", "agent", "informationExtractor", "textClassifier", "sentimentAnalysis",
                  "chainSummarization", "chainRetrievalQa")
REF_RE = re.compile(r"\$\(\s*(['\"])(.+?)\1\s*\)")


def walk_strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from walk_strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from walk_strings(v)


def short_type(t):
    return t.split(".")[-1]


def check(path, show_map=True, show_code=False):
    findings = []
    add = lambda lvl, msg: findings.append((lvl, msg))
    try:
        with open(path, encoding="utf-8") as f:
            wf = json.load(f)
    except Exception as e:  # noqa: BLE001
        print(f"\n=== {path}\n  ERROR  invalid JSON: {e}")
        return 1
    nodes = wf.get("nodes")
    conns = wf.get("connections")
    if not isinstance(nodes, list) or not isinstance(conns, dict):
        print(f"\n=== {path}\n  ERROR  not an n8n workflow (needs 'nodes' list and 'connections' object)")
        return 1

    by_name = {}
    for n in nodes:
        name = n.get("name")
        if name in by_name:
            add("ERROR", f"duplicate node name: {name!r}")
        by_name[name] = n
        for key in ("type", "typeVersion", "position", "parameters"):
            if key not in n:
                add("ERROR", f"node {name!r} has no '{key}'")

    incoming = {name: set() for name in by_name}
    outgoing = {}  # name -> kind -> list of target lists
    for src, kinds in conns.items():
        if src not in by_name:
            add("ERROR", f"connection from missing node {src!r}")
            continue
        for kind, outputs in kinds.items():
            outgoing.setdefault(src, {})[kind] = outputs
            for i, targets in enumerate(outputs or []):
                for t in targets or []:
                    tgt = t.get("node")
                    if tgt not in by_name:
                        add("ERROR", f"{src!r} [{kind}:{i}] -> missing node {tgt!r}")
                    else:
                        incoming[tgt].add((src, kind))

    has_respond = any(short_type(n["type"]) == "respondToWebhook" for n in nodes if "type" in n)

    for n in nodes:
        name, t = n.get("name"), n.get("type", "")
        st = short_type(t)
        p = n.get("parameters", {}) or {}
        if st == "stickyNote":
            continue

        # $('Node') references
        for s in walk_strings(p):
            for m in REF_RE.finditer(s):
                ref = m.group(2)
                if ref not in by_name:
                    add("ERROR", f"{name!r} references $('{ref}') but no such node exists")

        # secrets
        for s in walk_strings(p):
            for pat, label in SECRET_PATTERNS:
                if re.search(pat, s):
                    add("ERROR", f"{name!r}: possible {label} hard-coded in parameters")

        if st == "webhook":
            auth = p.get("authentication", "none")
            if auth in (None, "", "none"):
                add("ERROR", f"webhook {name!r} has no authentication (use headerAuth)")
            mode = p.get("responseMode", "onReceived")
            if mode != "responseNode":
                add("WARN", f"webhook {name!r} responseMode={mode!r}; the frontend usually needs 'responseNode'")
            elif not has_respond:
                add("ERROR", f"webhook {name!r} uses responseNode but there is no Respond to Webhook node")
            if p.get("httpMethod", "GET") != "POST":
                add("WARN", f"webhook {name!r} method is {p.get('httpMethod', 'GET')!r}, expected POST")

        if st.startswith("lmChat") or st.startswith("lmOpenAi"):
            temp = (p.get("options") or {}).get("temperature")
            if temp is None:
                add("WARN", f"model {name!r} has no explicit temperature (use 0 for extraction/classification)")
            elif isinstance(temp, (int, float)) and temp > 0.3:
                add("WARN", f"model {name!r} temperature={temp}; extraction/classification should be 0-0.3")

        if any(h in st for h in LLM_ROOT_HINTS):
            kinds_in = {k for _, k in incoming.get(name, set())}
            if "ai_languageModel" not in kinds_in:
                add("ERROR", f"{name!r} has no chat model connected (ai_languageModel)")
            if p.get("hasOutputParser") and "ai_outputParser" not in kinds_in:
                add("ERROR", f"{name!r} has hasOutputParser=true but no output parser connected")
            if st == "chainLlm" and not p.get("hasOutputParser"):
                add("WARN", f"{name!r} has no Structured Output Parser (JSON format is not enforced)")

        if n.get("onError") == "continueErrorOutput":
            outs = outgoing.get(name, {}).get("main", [])
            if len(outs) < 2 or not outs[1]:
                add("ERROR", f"{name!r} has onError=continueErrorOutput but its error output is not connected")

        if st == "if":
            outs = outgoing.get(name, {}).get("main", [])
            if len(outs) < 2 or not outs[1]:
                add("INFO", f"IF {name!r}: false branch is not connected (fine only if intended)")

        if st == "executeWorkflow":
            wid = p.get("workflowId")
            val = wid.get("value") if isinstance(wid, dict) else wid
            if not val:
                add("INFO", f"{name!r}: workflowId is empty -> select the sub-workflow after import")

        is_trigger = any(h.lower() in st.lower() for h in TRIGGER_HINTS)
        is_subnode = any(h in st for h in AI_SUBNODE_HINTS) and st not in ("vectorStoreSupabase",) or (
            st == "vectorStoreSupabase" and name in outgoing and any(k != "main" for k in outgoing[name]))
        if not is_trigger and not is_subnode and not incoming.get(name):
            add("WARN", f"{name!r} has no incoming connection (orphan node)")

        if n.get("credentials"):
            add("INFO", f"{name!r} carries credential references (ids/names only) - fine, but they must be re-selected after import")

    settings = wf.get("settings") or {}
    if not any(short_type(n.get("type", "")) == "errorTrigger" for n in nodes) and not settings.get("errorWorkflow"):
        add("INFO", "settings.errorWorkflow not set -> set it to the Error Handler in Workflow Settings after import")

    # ---- output ----
    print(f"\n=== {path}  ({wf.get('name', '?')}, {len([n for n in nodes if short_type(n.get('type','')) != 'stickyNote'])} nodes)")
    if show_map:
        for n in nodes:
            st = short_type(n.get("type", ""))
            if st == "stickyNote":
                continue
            flags = " ".join(f"{k}={n[k]}" for k in ("onError", "retryOnFail", "alwaysOutputData") if k in n)
            print(f"  - {n.get('name')}  [{st} v{n.get('typeVersion')}] {flags}".rstrip())
        print("  connections:")
        for src, kinds in conns.items():
            for kind, outs in kinds.items():
                for i, targets in enumerate(outs or []):
                    tg = [t.get("node") for t in (targets or [])]
                    if tg:
                        label = kind if kind != "main" else f"main:{i}"
                        print(f"    {src} [{label}] -> {', '.join(tg)}")
    if show_code:
        for n in nodes:
            if short_type(n.get("type", "")) == "code":
                print(f"\n  --- Code: {n.get('name')} ---")
                print("    " + (n.get("parameters", {}).get("jsCode") or n.get("parameters", {}).get("pythonCode") or "").replace("\n", "\n    "))
    order = {"ERROR": 0, "WARN": 1, "INFO": 2}
    for lvl, msg in sorted(findings, key=lambda x: order[x[0]]):
        print(f"  {lvl:<5}  {msg}")
    errors = sum(1 for lvl, _ in findings if lvl == "ERROR")
    print(f"  => {errors} error(s), {sum(1 for l, _ in findings if l == 'WARN')} warning(s)")
    return 1 if errors else 0


def main(argv):
    args = [a for a in argv if not a.startswith("--")]
    show_code = "--code" in argv
    show_map = "--quiet" not in argv
    if not args:
        print(__doc__)
        return 2
    files = []
    for a in args:
        if os.path.isdir(a):
            files += sorted(os.path.join(a, f) for f in os.listdir(a) if f.endswith(".json"))
        else:
            files.append(a)
    rc = 0
    for f in files:
        rc |= check(f, show_map=show_map, show_code=show_code)
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
