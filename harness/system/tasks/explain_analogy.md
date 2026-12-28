---
id: explain_analogy
name: Explain with an analogy
max_tokens: 620
---
## Prompt
{{request}}
LEVEL: {{level_name}}.

EXPLAIN IT WITH AN ANALOGY
{{guide}}
{{previous}}
PASSAGE (the student's notes, and other sources if any):
{{passages}}

Give:
- analogy: 2 to 4 sentences that tell the familiar story and how it works.
- pairs: 2 to 5 matches. "real" is a part named in the PASSAGE, "like" is its match in the familiar story.
- breaks: one sentence on where the comparison stops being true.
- paragraphs: 1 or 2 short paragraphs on the real thing, using only facts from the PASSAGE.
- remember: the one sentence to remember, about the real thing.
- found: "no" if the PASSAGE does not contain what the student asked for, otherwise "yes".

## Schema
```json
{
  "type": "object",
  "properties": {
    "found": { "type": "string", "enum": ["yes", "no"] },
    "analogy": { "type": "string", "minLength": 30, "maxLength": 700 },
    "pairs": {
      "type": "array", "minItems": 2, "maxItems": 5,
      "items": {
        "type": "object",
        "properties": { "real": { "type": "string", "minLength": 2, "maxLength": 120 }, "like": { "type": "string", "minLength": 2, "maxLength": 160 } },
        "required": ["real", "like"]
      }
    },
    "breaks": { "type": "string", "minLength": 15, "maxLength": 300 },
    "paragraphs": { "type": "array", "minItems": 1, "maxItems": 3, "items": { "type": "string", "minLength": 20, "maxLength": 700 } },
    "remember": { "type": "string", "minLength": 10, "maxLength": 300 }
  },
  "required": ["found", "analogy", "pairs", "breaks", "paragraphs", "remember"]
}
```

## How it is used
An analogy is about things no source mentions, so it cannot be checked like other text. It is kept apart from the facts and shown as the tutor's own. The code checks that the real parts are in the passage and that no new numbers appear.
