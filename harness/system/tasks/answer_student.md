---
id: answer_student
name: Answer a question the student asks
max_tokens: 320
---
## Prompt
The student is studying "{{title}}" at this level: {{level_name}}.

PASSAGE:
{{passage}}

STUDENT ASKS: {{question}}

Answer in 120 words at most, using the passage. If the passage does not answer it, write only NOT COVERED and stop. The tutor will then look in other sources. End with one short question that checks whether they followed.
