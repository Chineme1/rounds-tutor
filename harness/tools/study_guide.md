---
id: study_guide
name: Study guide
made_by: code
---
## What it does
Puts the key points of every section on one page, with questions to test yourself.

## When to use it
Before an exam, or to look something up.

## Schema
```json
{
  "type": "object",
  "properties": {
    "sections": {
      "type": "array",
      "minItems": 1,
      "maxItems": 80,
      "items": {
        "type": "object",
        "properties": {
          "title": {
            "type": "string",
            "minLength": 1,
            "maxLength": 160
          },
          "points": {
            "type": "array",
            "minItems": 1,
            "maxItems": 8,
            "items": {
              "type": "string",
              "minLength": 3,
              "maxLength": 400
            }
          }
        },
        "required": [
          "title",
          "points"
        ]
      }
    }
  },
  "required": [
    "sections"
  ]
}
```
