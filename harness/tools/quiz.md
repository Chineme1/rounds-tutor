---
id: quiz
name: Quiz
made_by: code
---
## What it does
Asks questions one at a time. A miss brings a hint and a second try, then the passage with the proof marked. Missed questions come back at the end of the quiz and again in the next review.

## When to use it
At the end of every lesson and in the warm-up. The number of questions falls and the difficulty rises with the level (see `policy.json`).

## Schema
```json
{
  "type": "object",
  "properties": {
    "questions": {
      "type": "array",
      "minItems": 1,
      "maxItems": 20,
      "items": {
        "type": "object",
        "properties": {
          "question": {
            "type": "string",
            "minLength": 5,
            "maxLength": 700
          },
          "correct": {
            "type": "string",
            "minLength": 1,
            "maxLength": 300
          },
          "wrong": {
            "type": "array",
            "minItems": 3,
            "maxItems": 3,
            "items": {
              "type": "string",
              "minLength": 1,
              "maxLength": 300
            }
          }
        },
        "required": [
          "question",
          "correct",
          "wrong"
        ]
      }
    }
  },
  "required": [
    "questions"
  ]
}
```
