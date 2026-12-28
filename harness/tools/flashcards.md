---
id: flashcards
name: Flashcards
made_by: model
max_tokens: 520
---
## What it does
A deck to flip through. The student says the answer before turning the card, then marks whether they knew it. Missed cards come round again.

## When to use it
For terms, facts and definitions.

## Prompt
Write 6 to 8 flashcards from the PASSAGE about "{{title}}".

PASSAGE:
{{passage}}

For each card:
- front: a short question.
- back: the answer from the passage, 20 words at most.

Cover different facts. Do not put the answer in the question.

## Schema
```json
{
  "type": "object",
  "properties": {
    "cards": {
      "type": "array",
      "minItems": 3,
      "maxItems": 40,
      "items": {
        "type": "object",
        "properties": {
          "front": {
            "type": "string",
            "minLength": 5,
            "maxLength": 220
          },
          "back": {
            "type": "string",
            "minLength": 1,
            "maxLength": 240
          }
        },
        "required": [
          "front",
          "back"
        ]
      }
    }
  },
  "required": [
    "cards"
  ]
}
```
