<img src="assets/icon.svg" width="76" alt="">

# Inbox Zero

A keyboard-first macOS inbox for the accounts already in Apple Mail. Electron and React run the desktop UI. The main process uses Effect and Apple events. There is no server to deploy, mail password to enter or separate mailbox to sync.

## Run on a Mac

Build with Node 24 and npm on macOS. Run `npm ci` and `npm run pack`, then copy **Inbox Zero.app** from `release/Inbox Zero-darwin-arm64/` into Applications on an Apple silicon Mac. Open it from there. Allow Inbox Zero to control Mail when macOS asks. To change that choice later, open System Settings → Privacy & Security → Automation → Inbox Zero → Mail.

Inbox Zero follows the Mac’s Light, Dark or Auto appearance while it’s open.

Keep Apple Mail running. You can close its window. Add accounts through System Settings → Internet Accounts and turn on Mail for each one. The app discovers the enabled accounts that Mail exposes, including iCloud. An account used for calendars alone will not appear.

Press **1–9** to pick an account, **0** for all inboxes, and **Tab** to cycle through Important and category views. Use **?** for shortcuts and **⌘K** for commands. **J** and **K** move the selection, **Return** reads, **Esc** goes back, **/** searches loaded mail, and **E** archives. Press **Z** within four seconds to cancel an archive. Use **H** to snooze, **U** to toggle read status and **F** to flag. **C** and **R** hand compose and reply to Mail. Review the sending address there before sending.

## What stays local

- Local rules immediately classify message headers. AI ranking is optional. Each request sends the sender and subject of up to 25 messages to OpenAI through the signed-in Codex CLI. The app looks for the npm launcher at `~/.local/bin/codex`, then in Node installations under `~/.nvm/versions/node`. No body, attachment or account list is included. Subjects can contain private information. Only run it for mail you can share with OpenAI. It uses your ChatGPT plan's Codex allowance.
- Snoozes are local to this Mac. They filter the loaded messages and do not create Mail reminders or background notifications. If a snoozed message falls outside the loaded range, load more to see it.
- Rankings live in memory for this session. The model cannot archive or change mail. The reader keeps nearby messages ready in a bounded memory cache. This can cause Apple Mail to download messages ahead of time. No message bodies are saved to disk by Inbox Zero. Use Mail to view rich content and attachments.
- Archive moves the selected message to an existing Archive or All Mail mailbox in the same account. It never deletes a message. Custom or localized folder names may be unavailable. Test one low-risk message on each provider before relying on its archive behavior.
- The app works on individual messages. It starts with a limited number of headers per account, so search and filters cover the loaded set. Use Mail for full archive search.

Read [the architecture notes](ARCHITECTURE.md) for the Apple integration, privacy and mobile constraints.

## Develop

Use Node 24 and npm on macOS. Run `npm ci`, then `npm start` to open the live app. Development builds may ask for Automation access separately. Run `npm run sample` for an isolated two-account inbox. Sample actions cannot reach Mail. AI still uses Codex if explicitly requested.

`npm test` runs focused service and decision tests. `npm run test:keyboard` exercises the sample inbox in Electron. `npm run check` checks TypeScript. `npm run perf` measures keyboard-to-body latency with sample messages. `npm run pack` builds and verifies an ad-hoc signed app for the current Mac in `release/`. It is a local build, without Developer ID notarization.
