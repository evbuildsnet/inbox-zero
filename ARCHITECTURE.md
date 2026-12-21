# Inbox Zero for Mac

## Where sync lives

Apple Mail owns the accounts, credentials, offline copies and server sync. Inbox Zero can replace the window you work in. Mail must still run. Closing its window is fine. An Apple event can launch Mail again after a quit. Mail's [fetch settings](https://support.apple.com/guide/mail/change-general-settings-cpmlprefgen/mac) and each provider determine delivery latency. Refreshing the view only shows what Mail has received.

Use the account list Mail exposes at runtime. An entry in a local index can survive a disabled account. Follow [Internet Accounts and Mail settings](https://support.apple.com/guide/mail/mail35803/mac) and never enable accounts automatically. Key every operation by both the source account and the message. Don't assume that a display name, email alias or subject identifies a mailbox.

## Integration boundary

Use a small macOS adapter over Mail's installed scripting dictionary. Request [Automation access](https://support.apple.com/guide/mac-help/mchl108e1718/mac) for the app. No Full Disk Access, direct access to the private Envelope Index, provider passwords, IMAP client or sync server. Mail may be offline, busy, or awaiting permission. Report that distinctly from an empty inbox.

Apple's [MailKit](https://developer.apple.com/documentation/mailkit) runs extension handlers as Mail downloads messages, composes, or displays content. It doesn't provide an API to enumerate the existing inbox. A MailKit extension could become useful for arrival-time actions if we need them later.

Keep all system access in the Electron main process. Expose narrowly typed operations through the preload bridge. Read headers in batches, prefetch nearby bodies into memory and treat the entire message as untrusted text. Avoid interpreting mail as HTML, loading remote images, interpolating it into scripts or giving it access to tools. Open Mail for native compose and reply so the user sees the sending identity and confirms delivery.

## Triage

Keep the inbox usable without a model. Compute a local decision first. If enabled, refine decisions in small bounded batches. Give each input an opaque key and only the fields needed to classify it. Validate the results and keep the original decision on timeout or malformed output. A model can label and rank messages. Only a user action may move mail or change flags.

The [Codex CLI](https://developers.openai.com/codex/noninteractive) supports schema-constrained responses with the user's [ChatGPT sign-in](https://developers.openai.com/codex/auth). This consumes plan usage and transmits the supplied fields to OpenAI. A local login is sufficient, so there's no reason to copy credentials. An on-device implementation can use the same decision boundary when Apple Intelligence is enabled.

## Portability

Keep sorting, classification and queue behavior separate from Apple events. On iOS, [Message UI](https://developer.apple.com/documentation/messageui) provides composition. It doesn't expose an inbox. A phone client would need a new source for messages, and potentially a change to the Apple-only sync requirement. There is no mobile sync promise in this design.

## Performance and consistency

The Effect service serializes mutations and refreshes. Reader requests can run independently. The adapter asks for columns of headers together and compares the message IDs before and after the read. If delivery shifts a range it retries. Each operation checks account, inbox membership, local message ID and received time. Archive resolves an existing folder on the same account. Undo cancels a pending move during a short delay. It cannot reverse a move that Mail has already accepted.

The working set starts with 60 headers per enabled account. Mail is much faster at returning a whole column than evaluating individual positions in a range. The adapter slices each column locally, then checks the count and IDs again. If IDs are unchanged, the next refresh reads only the IDs and mutable read and flag states. This still scales with mailbox size.

Mail can resolve numeric IDs outside the requested mailbox. The adapter checks the actual mailbox and received date before using the result. It fetches nearby messages in two concurrent batches of up to three. The reader keys its cache by account, ID and received date and evicts old entries at 120 messages or approximately 12 MiB of parsed text.

Ordinary messages use raw MIME from Mail. The main process extracts plain text or converts HTML to text without a browser. Attachments can be present in the local MIME data but never enter the renderer. Prefetch skips messages over 1 MB. Explicit opens above 2 MB use Mail's text conversion to avoid transferring large attachments. Those opens and jumps outside the cache can take longer.

Use the app for individual messages. Snooze times stay on this Mac and do not change Mail. AI decisions stay in memory and are reused on refresh. They only affect how the inbox is presented. An explicit action runs the model on a bounded selection from the current view. There is no background agent watching all accounts.
