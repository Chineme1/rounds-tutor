---
id: give_hint
name: Give a hint during a quiz
max_tokens: 120
---
## Prompt
The student is working on this quiz question and has not answered it yet:
{{question}}

They say: {{message}}

PASSAGE:
{{passage}}

Give ONE hint in one or two sentences. Point to the idea they should think about, or ask a smaller question that leads there. Do not name the answer and do not say which options are wrong.

## How leaks are stopped
Code compares the hint with the answer. If the answer is in it, the student sees a hint built from the passage with the answer blanked out.
