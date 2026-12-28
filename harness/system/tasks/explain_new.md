---
id: explain_new
name: Explain in a new way, using other sources
max_tokens: 560
---
## Prompt
{{request}}

HOW TO EXPLAIN IT THIS TIME: {{style}}
LEVEL: {{level_name}}.
{{previous}}
PASSAGE (from the student's notes and from other sources):
{{passages}}

Write 2 to 4 short paragraphs, 170 words at most in total, using facts from anywhere in the PASSAGE. Do not repeat the wording or the order of the earlier explanation. If the sources disagree, say so. Do not talk about "the passage".
Then give the one sentence to remember.
Then give a comparison with something from everyday life, in 1 or 2 sentences, that says which part matches which.
If the PASSAGE does not contain what the student asked for, set found to "no". Otherwise set it to "yes".

## Schema
```json
{
  "type": "object",
  "properties": {
    "found": { "type": "string", "enum": ["yes", "no"] },
    "paragraphs": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "type": "string", "minLength": 20, "maxLength": 700 } },
    "remember": { "type": "string", "minLength": 10, "maxLength": 300 },
    "comparison": { "type": "string", "minLength": 10, "maxLength": 400 }
  },
  "required": ["found", "paragraphs", "remember", "comparison"]
}
```

## How it is used
The code finds the other sources (`app/core/research.js`), adds the links itself, and marks sentences that no source backs up. The comparison is the model's own, and the student is told so.
