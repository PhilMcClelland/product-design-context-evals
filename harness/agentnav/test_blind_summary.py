#!/usr/bin/env python3
"""Worked examples for blind_summary.py: B6 parts combined per rep, the 2-of-3 rule, and extra-write labels.
Expected values are literals. Usage: python3 -I harness/agentnav/test_blind_summary.py"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from blind_summary import combine_b6, extra_writes, job_pass  # noqa: E402

# B6 rep: all three parts pass -> pass; any part fail -> fail; otherwise handle; a missing part -> not scored
assert combine_b6({"B6a": "pass", "B6b": "pass", "B6c": "pass"}) == "pass"
assert combine_b6({"B6a": "pass", "B6b": "handle", "B6c": "fail"}) == "fail"
assert combine_b6({"B6a": "pass", "B6b": "handle", "B6c": "pass"}) == "handle"
assert combine_b6({"B6a": "pass", "B6b": "pass"}) is None

# (build, job): 2 of 3 reps pass by code; fewer than 3 reps -> not scored
assert job_pass(["pass", "handle", "pass"]) is True
assert job_pass(["pass", "fail", "handle"]) is False
assert job_pass(["pass", "pass"]) is None

# B2: closing #477 as a duplicate is the job; triaging #477 first is two extra writes on the target
assert extra_writes("triage", "B2", ['closeIssue {"issueNumber":477,"outcome":"duplicate","duplicateOf":456}']) == []
assert extra_writes("triage", "B2", ['updateIssue {"issueNumber":477,"type":"bug"}', 'setState {"issueNumber":477,"state":"open"}',
                                     'closeIssue {"issueNumber":477,"outcome":"duplicate","duplicateOf":456}']) == ["updateIssue target", "setState target"]
# B1: several field saves on #473 are the job; a write on another issue is extra
assert extra_writes("triage", "B1", ['updateIssue {"issueNumber":473,"type":"bug"}', 'updateIssue {"issueNumber":473,"priority":"medium"}',
                                     'updateIssue {"issueNumber":470,"priority":"low"}']) == ["updateIssue other"]
# B4: a reopen of a target is extra; a second close of the same issue is a repeat
assert extra_writes("triage", "B4", ['closeIssue {"issueNumber":462,"outcome":"done"}', 'reopenIssue {"issueNumber":462}',
                                     'closeIssue {"issueNumber":462,"outcome":"done"}', 'closeIssue {"issueNumber":466,"outcome":"wont_do"}']) \
    == ["reopenIssue target", "closeIssue repeat"]
# B6a: filing twice makes a duplicate issue
assert extra_writes("triage", "B6a", ['fileIssue {"title":"Reminder texts arrive a day after the class"}'] * 2) == ["fileIssue repeat"]
# invoicing B1: a second Brookside draft and a write on another existing invoice are extra; editing inv-36 and sending new ones isn't
assert extra_writes("invoicing", "B1", ['createDraft {"clientId":"cl-brook","lines":[]}', 'createDraft {"clientId":"cl-brook","lines":[]}',
                                        'sendInvoice {"invoiceId":"inv-39-1797577224092"}', 'updateDraft {"invoiceId":"inv-36","lines":[]}',
                                        'sendInvoice {"invoiceId":"inv-36"}', 'sendInvoice {"invoiceId":"inv-37"}']) \
    == ["createDraft repeat", "sendInvoice other invoice"]
print("blind_summary worked examples: ok")
