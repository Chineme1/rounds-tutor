---
id: analogy_card
name: Analogy card
made_by: model
max_tokens: 360
---
## What it does
Shows a comparison with something familiar, matches the parts one by one, then asks the student where the comparison breaks down before showing the answer.

## When to use it
The idea is new and abstract, and the student is at level 1 or 2.

## Prompt
Give ONE everyday analogy for "{{title}}". Use a home, kitchen, traffic, sport or plumbing example.

PASSAGE:
{{passage}}

Give:
- analogy: 2 or 3 sentences.
- pairs: 2 to 4 matches. "real" is a part named in the passage, "like" is the matching part of the analogy.
- breaks: one sentence on where the analogy is wrong.

## Schema
```json
{
  "type": "object",
  "properties": {
    "analogy": { "type": "string", "minLength": 30, "maxLength": 600 },
    "pairs": {
      "type": "array", "minItems": 2, "maxItems": 5,
      "items": {
        "type": "object",
        "properties": { "real": { "type": "string", "minLength": 2, "maxLength": 120 }, "like": { "type": "string", "minLength": 2, "maxLength": 160 } },
        "required": ["real", "like"]
      }
    },
    "breaks": { "type": "string", "minLength": 15, "maxLength": 300 }
  },
  "required": ["analogy", "pairs", "breaks"]
}
```
