---
name: office
description: Create or edit Office files; inspect Office files and PDFs. Load before rendering, conversion, or recalculation to enable document_render, document_convert, and document_recalculate next step.
---

# Office task routing

Load `office-docx`, `office-pptx`, or `office-xlsx` to create, read, or edit; operations alone need no format skill.

If `document_render`, `document_convert`, or `document_recalculate` is not in your tools, load `office` with `skill`; they appear next step.

- `document_render`: Office or PDF images, visual checks, and appearance or slide checks required by the format skill; skip it when asked.
- `document_recalculate`: formulas, with `format: "xlsx"` or `"ods"`.
- `document_convert` with `format`; Office inputs only, not PDFs. For PDF export alone, check the copy is nonempty and starts with `%PDF-`, then deliver it without rendering.

Copy temporary outputs to the destination, keeping existing files unless asked to replace them. Reuse loaded skills.
