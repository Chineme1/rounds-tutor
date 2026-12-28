---
id: check_question
name: Answer a question without seeing the key
max_tokens: 30
temperature: 0
---
## Prompt
Use only the PASSAGE to answer. If two answers are both right, or none is, choose "X".

PASSAGE:
{{passage}}

QUESTION: {{question}}
{{options}}

## Schema
```json
{
  "type": "object",
  "properties": { "choice": { "type": "string", "enum": ["A", "B", "C", "D", "X"] } },
  "required": ["choice"]
}
```

## Why it exists
Each new question is answered a second time with the key hidden. If the two answers differ, the question is thrown away before the student sees it.
