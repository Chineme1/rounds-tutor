---
id: worked_example
name: Worked example
made_by: model
max_tokens: 420
---
## What it does
Walks through a short case one step at a time. The student does the last step alone, then compares.

## When to use it
The student is at level 2 or 3 and is about to apply the idea.

## Prompt
Write a short worked example that uses "{{title}}".

PASSAGE:
{{passage}}

Give:
- problem: a short patient case or problem, 1 to 3 sentences, that the passage is enough to solve.
- steps: 3 to 5 reasoning steps in order. Each is one sentence that uses a fact from the passage.
- answer: the conclusion in one sentence.

## Schema
```json
{
  "type": "object",
  "properties": {
    "problem": { "type": "string", "minLength": 30, "maxLength": 700 },
    "steps": { "type": "array", "minItems": 2, "maxItems": 6, "items": { "type": "string", "minLength": 15, "maxLength": 320 } },
    "answer": { "type": "string", "minLength": 10, "maxLength": 320 }
  },
  "required": ["problem", "steps", "answer"]
}
```
