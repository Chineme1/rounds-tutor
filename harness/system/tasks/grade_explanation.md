---
id: grade_explanation
name: Compare a student's explanation with the key points
max_tokens: 260
temperature: 0
---
## Prompt
A student answered this: "{{question}}"

STUDENT'S ANSWER:
{{answer}}

KEY POINTS:
{{points}}

For each key point, decide whether the student's answer says it. Wording does not matter, meaning does.
- "yes": the answer says it.
- "partly": the answer touches it but leaves something out.
- "no": the answer does not mention it, or says the opposite.

Then write feedback: one sentence on what the student got right, and one question that would help them find what is missing. Do not state the missing point.

## Schema
Built by code from the number of key points: p1, p2, ... as "yes", "partly" or "no", plus feedback.
