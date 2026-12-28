---
id: compare_table
name: Compare side by side
made_by: model
max_tokens: 420
---
## What it does
Builds a table of two things that are easy to mix up. One side of each row is hidden. The student says it from memory, then uncovers it.

## When to use it
The section contains two things a student could confuse.

## Prompt
Pick the two things in the PASSAGE that students are most likely to mix up and compare them.

PASSAGE:
{{passage}}

Give:
- a and b: the names of the two things.
- rows: 3 to 5 rows. "feature" is what is compared, "a" and "b" are short facts from the passage, 12 words at most.

## Schema
```json
{
  "type": "object",
  "properties": {
    "a": { "type": "string", "minLength": 2, "maxLength": 80 },
    "b": { "type": "string", "minLength": 2, "maxLength": 80 },
    "rows": {
      "type": "array", "minItems": 3, "maxItems": 6,
      "items": {
        "type": "object",
        "properties": {
          "feature": { "type": "string", "minLength": 2, "maxLength": 100 },
          "a": { "type": "string", "minLength": 2, "maxLength": 180 },
          "b": { "type": "string", "minLength": 2, "maxLength": 180 }
        },
        "required": ["feature", "a", "b"]
      }
    }
  },
  "required": ["a", "b", "rows"]
}
```
