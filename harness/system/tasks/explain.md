---
id: explain
name: Explain the section at the student's level
max_tokens: 420
---
## Prompt
Explain "{{title}}" to the student.

LEVEL: {{level_name}}. {{level_teach}}
{{missed}}
PASSAGE:
{{passage}}

Write 2 to 4 short paragraphs, 150 words at most in total. Then give the one sentence the student should remember.

## Schema
```json
{
  "type": "object",
  "properties": {
    "paragraphs": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "type": "string", "minLength": 20, "maxLength": 700 } },
    "remember": { "type": "string", "minLength": 10, "maxLength": 300 }
  },
  "required": ["paragraphs", "remember"]
}
```
