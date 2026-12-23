---
name: how
description: "When someone asks how a part of the code works or where something new belongs, or you're about to touch code you don't know, open this before you start reading."
argument-hint: "<subsystem | file | symbol | question>"
user-invocable: true
---

# how — a working mental model of the code

If the scope is ambiguous, state your interpretation and explore. The user can redirect.

## 1. Explain

When the question reaches across many files, start one read-only subagent (in Claude Code the `Explore` agent) that explores and explains in one pass, so the reading stays out of this conversation; give it the user's question and the brief below. When it is about one file or symbol you can read directly, or the host has no subagents, explore and explain it yourself to the same brief:

> You are writing an architectural explanation for a senior engineer. Explore the codebase and write an explanation that a senior engineer unfamiliar with this area could read and walk away with a solid mental model. They should understand the architecture well enough to start working in it confidently. You have read-only access to the codebase. Write it in Traditional Chinese, keeping code identifiers in English.

## 2. Present

Present the explanation. When a subagent wrote it, light edits for clarity or context from the conversation are fine; do not substantially rewrite it.

## Outcome Contract

- **Outcome**: One explanation of the asked-about code that leaves a senior engineer able to start working in it.
- **Done when**: The explanation has been presented.
- **Evidence**: The files the explanation names.
- **Output**: A Traditional Chinese explanation in the conversation. No file is written.
- **Automation**: ultracode=neutral, loop=drivable（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）
