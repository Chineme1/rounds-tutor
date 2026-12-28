# Ways to explain

Each file teaches the tutor one way to explain something. The tutor uses them when a student asks for another way, asks for one by name ("explain it with an analogy"), or picks one from **Choose how**.

- **How to do it** and **Good example** are sent to the model, so write them to the model.
- **types** says what kind of material it suits: process, comparison, structure, quantity or idea.
- **asks** lists words a student might use to ask for it.

The tutor tries a way that suits the material and has not been used on it yet. It then watches the quiz that follows and leans toward the ways this student does better with. Early on that is only a hint, because a few quizzes say little.

To add one: copy a file, change it, add its name to `ways` in `harness/manifest.json`, and run `npm test`. Keep it under 260 words, because small models lose track of long instructions.
