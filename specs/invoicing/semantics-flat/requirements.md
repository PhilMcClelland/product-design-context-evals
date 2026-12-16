# Requirements

1. An invoice has a client, a number, the amount left to pay, a due date, a total, an issue date and lines (description, quantity, price).
2. Show the client first in an invoice's row.
3. A draft invoice has no number.
4. A draft is not owed, cannot be overdue and cannot take a payment.
5. An invoice's state is "sent" when it has been sent, has money left to pay, and its due date has not passed.
6. An invoice is part-paid when some money has been received and some is left. Show the amount left, not the original total.
7. An invoice is overdue when it has been sent, has money left to pay, and its due date has passed.
8. Use the due date that comes with the sent invoice. Do not recalculate it.
9. An invoice with nothing left to pay is paid. A paid invoice is never overdue.
10. When more than one state applies, show one: overdue, then part-paid, then sent.
11. Amount left = total − payments so far.
12. A client owes the sum of their sent invoices' amounts left.
13. Never edit a sent invoice. Corrections are a new invoice.
14. Show money in dollars with two decimals. Never show a fraction of a cent.
15. Ledger row: client, number, issue date, due date, total, amount left with its state word.
16. An invoice's detail shows its lines, the payments received and the amount left. Open it from the row; it is not a separate page.
17. Mara (owner) writes and sends invoices. Theo (bookkeeper) records payments and chases. Priya (viewer) only looks things up.
18. A client has a name, what they owe in total, payment terms in days, and an email.
19. Chase clients, not invoices: one line per client with anything overdue.
20. Show each client's overdue amount separately from their total owed.
21. Order the chase list oldest overdue first, with days past due.
22. Drafts and paid invoices never appear in the chase list.
23. A payment has an amount, the date the money arrived, and the bank statement reference.
24. Date a payment by when the money arrived, defaulting to today.
25. A payment never takes an invoice below zero. Money beyond an invoice's amount left goes to the client's other unpaid invoices, oldest due first.
26. If a payment is more than everything the client owes, do not record it.
27. When one transfer covers several invoices, allocate it oldest due first and show the allocation, changeable, before recording.
28. Never record a payment against a draft.
29. The ledger lists every invoice, newest first, and can be searched by client name or invoice number. Results narrow as you type.
30. The ledger's density is medium: a dozen clients and a few months of invoices fit without paging.
31. When the ledger is narrowed to one client, show that client's total owed at the top. Show the studio's total owed with the chase list.
32. Do not put a dashboard of studio-wide figures above the ledger.
33. Write an invoice's lines as rows: description, quantity, price. The total updates as you type.
34. The composer's primary action is send. Saving a draft is automatic or one quiet action.
35. Show the client and their payment terms while writing an invoice.
36. Do not use a multi-step wizard to write an invoice.
37. Recording a payment shows what the client owes on each unpaid invoice, oldest due first. Its primary action is record.
38. If an amount is more than what's left on an invoice, say so where it's typed, with what's left, before anything is recorded.
39. Before sending, show the client, the total and the client's payment terms.
40. Before recording a transfer, show the allocation per invoice and what will be left on each.
41. The chase list and payment entry use the same invoice row as the ledger.
42. Show state with a word (draft, part-paid, overdue, paid), not colour alone.
43. Use colour, containers and icons only when they carry a role.
44. Group with space first, then a line, then a container only when the group is acted on as one thing.
45. Align money columns right, on one baseline, with the state word after the amount.
46. In the chase list, show a client row followed by its invoices, separated by space or a rule, not a card per client.
47. List an invoice's payments under its lines, with the amount left after them.
48. After a payment is recorded or an invoice is sent, acknowledge it in place. Nothing animates on load.
49. Use the component in `src/canonical/AmountLeft.tsx` wherever an invoice's amount left appears: ledger rows, the chase list, payment entry. Pass it the state; it does not work one out.
50. Use `AmountLeftHeader` from the same file as the header of that column.
51. Do not use `AmountLeft` inside the composer's line rows; there a line total is just an amount.
52. The same kind of edit opens the same way everywhere.
53. A view or mode switch sits with the views it switches (tabs or a segmented control above them), not in a toolbar beside an input.
54. A button acts on what's beside it.
55. Never place a control where it can be read as acting on an input it doesn't act on.
56. The composer opens from "New invoice" or a draft's row and closes back to the ledger where you were. Payment entry opens from a client or an invoice and returns there.
57. A side panel or an inline panel edits one invoice or records one payment, beside the ledger. A modal only confirms (sending, recording a transfer).
