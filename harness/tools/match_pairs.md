---
id: match_pairs
name: Matching game
made_by: model
max_tokens: 420
---
## What it does
Terms on one side and meanings on the other. The student pairs them up.

## When to use it
For vocabulary, or things with one clear job each.

## Prompt
Pick 5 or 6 terms from the PASSAGE and say what each one is or does.

PASSAGE:
{{passage}}

For each pair:
- term: 4 words at most, as written in the passage.
- meaning: what it is or does, 14 words at most. Do not use the term itself.

## Schema
```json
{
  "type": "object",
  "properties": {
    "pairs": {
      "type": "array",
      "minItems": 3,
      "maxItems": 8,
      "items": {
        "type": "object",
        "properties": {
          "term": {
            "type": "string",
            "minLength": 1,
            "maxLength": 80
          },
          "meaning": {
            "type": "string",
            "minLength": 4,
            "maxLength": 200
          }
        },
        "required": [
          "term",
          "meaning"
        ]
      }
    }
  },
  "required": [
    "pairs"
  ]
}
```
