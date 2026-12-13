#!/usr/bin/env python3
"""Builds the importable n8n workflow JSON files into n8n/ (prompts are read from prompts/).
Usage: python3 scripts/build_n8n.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import build_wf2  # noqa: E402
import build_others as o  # noqa: E402

OUT = os.path.join(ROOT, "n8n")
os.makedirs(OUT, exist_ok=True)
FILES = [
    ("WF-1_Knowledge_Base_Ingest.json", o.wf1),
    ("WF-2_Ticket_Intake_Triage.json", build_wf2.build),
    ("WF-3_Approval_Reply.json", o.wf3),
    ("WF-4_Track_Ticket.json", o.wf4),
    ("WF-5_Staff_Send_Reply.json", o.wf5),
    ("WF-6_Manager_Assistant.json", o.wf6),
    ("WF-7_Daily_Report.json", o.wf7),
    ("WF-9_Error_Handler.json", o.wf9),
]
for fname, fn in FILES:
    wf = fn(ROOT)
    wf.save(os.path.join(OUT, fname))
    print(f"wrote n8n/{fname}  ({len(wf.nodes)} nodes)")
