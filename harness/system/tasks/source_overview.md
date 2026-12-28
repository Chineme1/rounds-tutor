---
id: source_overview
name: Introduce new material
max_tokens: 320
---
## Prompt
A student just added "{{title}}". These are its main points:
{{points}}

Give:
- summary: 2 or 3 sentences that say what this material covers. Use only the points above.
- question1, question2, question3: three short questions a curious student could ask about it. The points above must be enough to answer them.

## Schema
```json
{
  "type": "object",
  "properties": {
    "summary": { "type": "string", "minLength": 30, "maxLength": 700 },
    "question1": { "type": "string", "minLength": 8, "maxLength": 160 },
    "question2": { "type": "string", "minLength": 8, "maxLength": 160 },
    "question3": { "type": "string", "minLength": 8, "maxLength": 160 }
  },
  "required": ["summary", "question1", "question2", "question3"]
}
```
