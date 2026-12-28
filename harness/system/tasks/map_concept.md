---
id: map_concept
name: Work out what a section teaches
max_tokens: 420
---
## Prompt
Read the PASSAGE and list what a student must know from it.

PASSAGE titled "{{title}}":
{{passage}}

Give:
- type: "process" if it describes steps in order, "comparison" if it contrasts things, "structure" if it describes parts, "quantity" if it centers on a formula, otherwise "idea".
- points: 3 to 5 facts from the passage. Each is one complete sentence that makes sense alone.

## Schema
```json
{
  "type": "object",
  "properties": {
    "type": { "type": "string", "enum": ["process", "comparison", "structure", "quantity", "idea"] },
    "points": { "type": "array", "minItems": 3, "maxItems": 5, "items": { "type": "string", "minLength": 15, "maxLength": 260 } }
  },
  "required": ["type", "points"]
}
```
