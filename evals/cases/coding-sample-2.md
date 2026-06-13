---
type: coding
expected: "Fix the off-by-one error in the pagination logic"
---

Fix the pagination bug in the product listing endpoint. The current implementation returns the wrong page when page number is 1 (returns page 2 instead). Also ensure the total count header is correctly set.
