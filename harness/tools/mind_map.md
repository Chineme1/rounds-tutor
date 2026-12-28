---
id: mind_map
name: Mind map
made_by: model
max_tokens: 520
---
## What it does
Shows how the ideas in the material connect. Branches open and close.

## When to use it
At the start, to see the whole topic, or at the end, to pull it together.

## Prompt
Make a mind map of "{{title}}" from the PASSAGE.

PASSAGE:
{{passage}}

Give:
- center: the main idea, 5 words at most.
- branches: 3 to 5 parts of it. "label" is 5 words at most. "items" are 2 to 4 short facts from the passage, 10 words at most each.

## Schema
```json
{
  "type": "object",
  "properties": {
    "center": {
      "type": "string",
      "minLength": 2,
      "maxLength": 90
    },
    "branches": {
      "type": "array",
      "minItems": 2,
      "maxItems": 12,
      "items": {
        "type": "object",
        "properties": {
          "label": {
            "type": "string",
            "minLength": 2,
            "maxLength": 120
          },
          "items": {
            "type": "array",
            "minItems": 1,
            "maxItems": 8,
            "items": {
              "type": "string",
              "minLength": 2,
              "maxLength": 280
            }
          }
        },
        "required": [
          "label",
          "items"
        ]
      }
    }
  },
  "required": [
    "center",
    "branches"
  ]
}
```
