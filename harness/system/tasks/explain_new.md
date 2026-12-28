---
id: explain_new
name: Explain in a new way
max_tokens: 480
---
## Prompt
{{request}}
LEVEL: {{level_name}}.

EXPLAIN IT THIS WAY: {{way_name}}
{{guide}}
{{previous}}
PASSAGE (the student's notes, and other sources if any):
{{passages}}

Write 2 to 4 short paragraphs, 170 words at most in total. Use only facts from the PASSAGE, from any part of it. Do not repeat the wording or the order of the earlier explanation. If the sources disagree, say so. Do not talk about "the passage" or name the method you are using.
Then give the one sentence to remember.
If the PASSAGE does not contain what the student asked for, set found to "no". Otherwise set it to "yes".

## Schema
```json
{
  "type": "object",
  "properties": {
    "found": { "type": "string", "enum": ["yes", "no"] },
    "paragraphs": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "type": "string", "minLength": 20, "maxLength": 700 } },
    "remember": { "type": "string", "minLength": 10, "maxLength": 300 }
  },
  "required": ["found", "paragraphs", "remember"]
}
```

## How it is used
The guide comes from `harness/teaching/ways/`. The code finds the other sources (`app/core/research.js`), adds the links itself, and marks sentences that no source backs up.
