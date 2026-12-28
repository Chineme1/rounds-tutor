---
id: write_open_question
name: Write one hard open question
max_tokens: 360
---
## Prompt
Write ONE hard question about "{{title}}" that a student must answer in their own words. Ask what would happen if one part failed, or why one step must come before another. Do not ask for a definition.

PASSAGE:
{{passage}}

Give:
- question: one or two sentences.
- points: 2 to 4 facts from the passage that a full answer must include, each one sentence.
{{avoid}}
## Schema
```json
{
  "type": "object",
  "properties": {
    "question": { "type": "string", "minLength": 20, "maxLength": 600 },
    "points": { "type": "array", "minItems": 2, "maxItems": 4, "items": { "type": "string", "minLength": 10, "maxLength": 260 } }
  },
  "required": ["question", "points"]
}
```
