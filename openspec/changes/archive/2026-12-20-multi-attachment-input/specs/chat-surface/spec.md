# Spec Delta

## MODIFIED Requirements

### Requirement: ChatSurface SHALL support local Markdown and text file context

ChatSurface MUST let the user select multiple local files, read supported documents in the browser, normalize them to text, and attach the ordered batch to the next non-empty Prompt without changing text-only Prompt behavior. Images remain separate media inputs and unknown files remain generic attachments.

#### Scenario: Select multiple supported files

- **WHEN** the user selects one or more files within the batch limits
- **THEN** the composer shows every file name and its loading or success state, while normalized content remains local until the user sends the Prompt

#### Scenario: Select an unknown file type

- **WHEN** the user selects a file whose extension is not recognized by the local parser
- **THEN** ChatSurface keeps the file as a generic attachment instead of rejecting it for its type

#### Scenario: Reject an oversized batch

- **WHEN** the selected batch would contain more than 15 files or more than 20 MiB of original bytes
- **THEN** ChatSurface rejects only the new addition, preserves the current Prompt and accepted files, and shows an actionable count or total-size error

#### Scenario: Send a Prompt with mixed file context

- **WHEN** the user sends non-empty text with successfully prepared text, image, or generic attachments
- **THEN** ChatSurface sends the original question with all prepared attachments in selection order, clears the Prompt and attachments only after request acceptance, and renders the user-visible submission

#### Scenario: Remove one selected file

- **WHEN** the user removes one file before sending
- **THEN** ChatSurface removes only that attachment, keeps the remaining order and Prompt text, and the next Prompt contains no removed content

#### Scenario: Recover from reading or sending failure

- **WHEN** one file fails to parse or Prompt submission fails
- **THEN** ChatSurface stops the affected pending state, preserves the Prompt and attachment batch, and exposes retry or removal without creating a duplicate submission

#### Scenario: Preserve known table and document normalization

- **WHEN** the batch contains CSV, XLSX, PDF, or DOCX files that can be parsed
- **THEN** ChatSurface sends each normalized text context with its filename and stable delimiters, in the same order as the selected files

#### Scenario: Keep image routing separate

- **WHEN** the batch contains images and a multimodal model is configured
- **THEN** ChatSurface sends images as media attachments and does not convert them into document text context

#### Scenario: Select a supported file

- **WHEN** the user selects a supported document within the batch limits
- **THEN** the composer shows its file name and a readable loading or success state while its normalized content remains local until Prompt submission

#### Scenario: Reject an unsupported or oversized file

- **WHEN** the user selects a file that cannot be read or that would exceed the batch count or total-size limit
- **THEN** ChatSurface keeps the current Prompt and accepted files, and shows an actionable error without rejecting a file merely because its extension is unknown

#### Scenario: Send a Prompt with file context

- **WHEN** the user sends non-empty text with one or more successfully prepared text attachments
- **THEN** ChatSurface sends the original question followed by all clearly delimited file contexts in order and clears them only after acceptance

#### Scenario: Remove a selected file

- **WHEN** the user removes one selected file before sending
- **THEN** ChatSurface removes only that file and leaves the remaining files and Prompt unchanged

#### Scenario: Select a supported table file

- **WHEN** the user selects a CSV or XLSX file within the batch limits
- **THEN** ChatSurface parses it locally, shows its status, and keeps its normalized table text local until submission

#### Scenario: Normalize a CSV file

- **WHEN** a CSV contains quoted commas, escaped quotes, or embedded newlines
- **THEN** ChatSurface preserves cell boundaries inside that attachment's stable text context

#### Scenario: Normalize an XLSX workbook

- **WHEN** an XLSX workbook contains multiple non-empty worksheets
- **THEN** ChatSurface includes every non-empty worksheet with its name and displayed values inside the ordered batch context

#### Scenario: Reject an invalid table file

- **WHEN** a CSV or XLSX is empty, malformed, or exceeds its normalization limit
- **THEN** ChatSurface preserves the Prompt and other attachments and shows an actionable error for the failed item

#### Scenario: Send a Prompt with table context

- **WHEN** the user sends non-empty text with one or more successfully parsed table attachments
- **THEN** ChatSurface sends each table's filename and normalized content through the existing Prompt API in selection order

### Requirement: ChatSurface SHALL accept pasted clipboard images as attachments

ChatSurface SHALL add every supported image found in the composer clipboard to the current attachment batch. Text-only paste SHALL remain ordinary composer text input, and pasted image data SHALL not be inserted into the text value.

#### Scenario: Paste supported images

- **WHEN** the composer is focused and the clipboard contains one or more supported images
- **THEN** ChatSurface appends each image to the attachment list in clipboard order and sends them through the image attachment path on the next non-empty Prompt

#### Scenario: Paste text without an image

- **WHEN** the composer is focused and the clipboard contains text but no supported image
- **THEN** ChatSurface inserts the text at the browser-provided caret position and does not create an attachment

#### Scenario: Paste images alongside text

- **WHEN** the clipboard contains text and one or more supported images
- **THEN** ChatSurface keeps the pasted text in the composer and appends the images without duplicating or replacing existing text or attachments

#### Scenario: Paste a supported image

- **WHEN** the composer clipboard contains one supported PNG, JPEG, GIF, or WebP image
- **THEN** ChatSurface appends it to the current attachment list and sends it through the existing image attachment path

#### Scenario: Paste an image alongside text

- **WHEN** the clipboard contains text and a supported image
- **THEN** ChatSurface preserves the text and appends the image without replacing existing attachments

### Requirement: Pasted image handling SHALL preserve existing attachment reliability

Pasted images SHALL use the batch count and total-size constraints, expose the same pending, success, failure, remove, retry, and send-preservation behavior as file-selected images, and SHALL not create a duplicate Prompt while images are being prepared.

#### Scenario: Reject a pasted image that exceeds batch limits

- **WHEN** a pasted image would exceed 15 attachments or 20 MiB total
- **THEN** ChatSurface keeps the composer text and existing attachments, shows an actionable error, and does not append the rejected image

#### Scenario: Retry a failed pasted image

- **WHEN** preparation of one pasted image fails after it is accepted
- **THEN** ChatSurface keeps that image available for retry or removal, restores the actionable composer state, and does not send a Prompt automatically

#### Scenario: Send after pasted images are ready

- **WHEN** the user submits non-empty text with a successfully prepared mixed batch
- **THEN** ChatSurface sends one Prompt containing the text and all prepared attachments, then clears the text and batch only after the request is accepted

#### Scenario: Reject an unsupported or oversized pasted image

- **WHEN** a pasted image is unsupported or would exceed the batch count or total-size limit
- **THEN** ChatSurface keeps the composer text and existing attachments, shows an actionable error, and does not append the rejected image

#### Scenario: Send after a pasted image is ready

- **WHEN** the user submits non-empty text after one pasted image is prepared
- **THEN** ChatSurface sends that image together with all other prepared attachments and clears the batch only after acceptance

### Requirement: ChatSurface SHALL preserve and clearly replay uploaded text context

ChatSurface MUST preserve all uploaded text and attachment metadata for model context while rendering the user's question and compact attachment summaries on send and history replay. State initialization, history refresh, and event replay MUST NOT remove already-rendered user messages or create duplicate visible copies of the same submitted Prompt.

#### Scenario: Model receives ordered uploaded content

- **WHEN** the user submits a question with multiple text attachments
- **THEN** the Prompt contains every normalized file text, filename, explicit boundaries, and the original attachment order

#### Scenario: User question remains visible with multiple files

- **WHEN** a user message containing a mixed attachment batch is rendered immediately or restored from history
- **THEN** the user question is shown as the main bubble content and all files are shown as compact summaries without rendering Base64 or full file bodies in the bubble

#### Scenario: Initialization does not erase a submitted question

- **WHEN** a session state or history response completes after a user Prompt was optimistically rendered
- **THEN** the existing user message remains in the conversation, equivalent history is reconciled without a duplicate, and pending interaction items are merged without replacing the list

#### Scenario: Existing file-context messages remain readable

- **WHEN** history contains a Prompt created by a previous single-file context format
- **THEN** ChatSurface extracts the question and filename for display while preserving the stored full Prompt for model context

#### Scenario: User question remains available after refresh

- **WHEN** the user reloads or re-enters a Session after a multi-attachment Prompt has been accepted
- **THEN** the history view shows the original question and every attachment summary without showing the full file body or Base64 in the user bubble

#### Scenario: Model receives uploaded content as authoritative context

- **WHEN** the user submits a question with a selected text attachment
- **THEN** the Prompt contains its complete text, filename, explicit boundaries, and the instruction to use the provided text directly

#### Scenario: User question remains visible with a long file

- **WHEN** a user message contains one long file among a mixed batch
- **THEN** the user question remains the main bubble content and every file is rendered as a compact summary
