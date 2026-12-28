---
id: order_steps
name: Put the steps in order
made_by: model
max_tokens: 320
---
## What it does
Shuffles the steps of a process. The student moves them into order, then sees which ones were out of place.

## When to use it
The section describes something that happens in a fixed order.

## Prompt
List the steps of "{{title}}" in the order they happen in the PASSAGE.

PASSAGE:
{{passage}}

Give 4 to 6 steps. Each is one short sentence, 14 words at most. Do not number them and do not use words like "first", "then" or "finally".

## Schema
```json
{
  "type": "object",
  "properties": {
    "steps": { "type": "array", "minItems": 4, "maxItems": 7, "items": { "type": "string", "minLength": 8, "maxLength": 160 } }
  },
  "required": ["steps"]
}
```
