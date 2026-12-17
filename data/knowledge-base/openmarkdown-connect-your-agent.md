---
title: "OpenMarkdown: connect your AI agent"
product: openmarkdown
summary: Set up the OpenMarkdown agent bridge so Claude Code, Codex, or Cursor can work in your document.
updated: 2026-12-17
---

OpenMarkdown's agent bridge is an MCP server published on npm as `@appsthatmatter/openmarkdown-mcp`. With it, your agent can see your selection and make edits that you can undo.

## Claude Code

```sh
claude mcp add --transport stdio openmarkdown -- npx -y @appsthatmatter/openmarkdown-mcp
```

## Other agents

Codex CLI, Cursor, and any other MCP client can run the bridge through `npx` with the same package name.

## Good to know

- Every agent edit can be undone with ⌘Z or Ctrl+Z, and stays unsaved until you've reviewed it.
- The bridge only accepts connections from your own computer.
- When you report a bridge problem, include the package version and the agent you use.
