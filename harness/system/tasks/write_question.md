---
id: write_question
name: Write one multiple-choice question
max_tokens: 360
---
## Prompt
Write ONE multiple-choice question about this fact: "{{focus}}"

KIND OF QUESTION: {{style}}

PASSAGE:
{{passage}}

Give:
- question: ends with a question mark. Must not contain the answer.
- correct: the right answer, 12 words at most.
- wrong1, wrong2, wrong3: three clearly wrong answers of the same kind and length as the right one.
- quote: words copied exactly from the passage that prove the right answer.
- why: one sentence explaining why the right answer is right.
{{avoid}}
## Schema
```json
{
  "type": "object",
  "properties": {
    "question": { "type": "string", "minLength": 15, "maxLength": 600 },
    "correct": { "type": "string", "minLength": 1, "maxLength": 160 },
    "wrong1": { "type": "string", "minLength": 1, "maxLength": 160 },
    "wrong2": { "type": "string", "minLength": 1, "maxLength": 160 },
    "wrong3": { "type": "string", "minLength": 1, "maxLength": 160 },
    "quote": { "type": "string", "minLength": 10, "maxLength": 400 },
    "why": { "type": "string", "minLength": 10, "maxLength": 400 }
  },
  "required": ["question", "correct", "wrong1", "wrong2", "wrong3", "quote", "why"]
}
```

## Why it is built this way
The model gives the right answer and three wrong ones in named fields, and code shuffles them. Small models favor certain letters when they are asked to place the answer themselves. The quote lets code check that the answer really is in the student's material.
