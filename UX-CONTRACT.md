# Finance UX and data rules
- Dashboard is the default. Select month; editing links go to that month, mark/unmark manually for that exact month. No automatic payment.
- Contas fixas and Parceladas are the only planning totals. Financing is simulation only. Bank balances and card details are separate; never double count card purchases and faturas.
- A confirmed card link replaces the estimate with the reported bill for its due month, preserving divisor. Missing data is not zero. Label bank actual, manual estimate and missing data. No changes to existing payment flags or values from import.
- Scenario assumes monthly payment from selected start, in memory only. Card purchase end is estimated from provider installment metadata and posting dates, not due or paid status. Highlight when estimate exceeds manual plan; do not invent matches.
- Loading, error, stale and empty states state what is known. Never send bank data outside owner-authorized storage. Authentication/RLS remain required.
- One working month is shared between overview, commitments, budget, investment and reports during navigation. Month selection is view state; it does not rewrite financial data. Manual payment/receipt actions receive the selected month explicitly. Independent bank statement period remains clearly labeled. Planning totals round each monetary item to cents before aggregation.
