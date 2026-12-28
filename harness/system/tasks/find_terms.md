---
id: find_terms
name: Choose what to look up
max_tokens: 80
temperature: 0
---
## Prompt
A student needs an explanation from another source. Choose what to look up in an encyclopedia.

STUDENT SAYS: {{question}}

THEY ARE STUDYING "{{title}}":
{{passage}}

Give the title of the encyclopedia article most likely to explain this, and the title of a broader article to try if that one does not exist. Use the common name of the thing itself, 1 to 5 words, such as "Loop of Henle". Do not write a question.

## Schema
```json
{
  "type": "object",
  "properties": {
    "article": { "type": "string", "minLength": 2, "maxLength": 80 },
    "broader": { "type": "string", "minLength": 2, "maxLength": 80 }
  },
  "required": ["article", "broader"]
}
```
