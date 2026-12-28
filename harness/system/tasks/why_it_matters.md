---
id: why_it_matters
name: Open the lesson with why it matters
max_tokens: 320
---
## Prompt
A student is about to learn "{{title}}". Make them want to know it.

PASSAGE:
{{passage}}

Give:
- importance: 1 or 2 sentences on why this idea matters.
- application: 1 or 2 sentences on where a clinician or scientist would use it.
- tidbit: the most surprising fact in the passage, in one sentence.
- tidbit_quote: the words copied exactly from the passage that the tidbit comes from.

## Schema
```json
{
  "type": "object",
  "properties": {
    "importance": { "type": "string", "minLength": 20, "maxLength": 420 },
    "application": { "type": "string", "minLength": 20, "maxLength": 420 },
    "tidbit": { "type": "string", "minLength": 10, "maxLength": 320 },
    "tidbit_quote": { "type": "string", "minLength": 10, "maxLength": 400 }
  },
  "required": ["importance", "application", "tidbit", "tidbit_quote"]
}
```
