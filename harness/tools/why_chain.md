---
id: why_chain
name: Why chain
made_by: model
max_tokens: 380
---
## What it does
Shows a fact and asks "why?". The student answers in their own words, then sees the reason and moves to the next link.

## When to use it
The student can state the facts but may not see how they connect.

## Prompt
Pick 3 facts from the PASSAGE that each have a reason given in the PASSAGE.

PASSAGE:
{{passage}}

For each, give:
- fact: the fact in one sentence, without the reason.
- why: the reason from the passage, in one sentence.

## Schema
```json
{
  "type": "object",
  "properties": {
    "links": {
      "type": "array", "minItems": 2, "maxItems": 4,
      "items": {
        "type": "object",
        "properties": { "fact": { "type": "string", "minLength": 15, "maxLength": 260 }, "why": { "type": "string", "minLength": 15, "maxLength": 320 } },
        "required": ["fact", "why"]
      }
    }
  },
  "required": ["links"]
}
```
