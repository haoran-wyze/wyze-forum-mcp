# Wyze Forum MCP

MCP server for [Wyze Forum](https://forums.wyze.com/latest) (Discourse). No API key required; uses public JSON endpoints.

## Tools

- **browse_wyze_forum_latest** – List latest topics (title, replies, views, excerpt, tags, link). Optional: `page`, `limit`.
- **get_wyze_forum_topic** – Get one topic with its posts. Required: `topic_id` (number).

## Setup in Cursor

Already wired in this project via `.cursor/mcp.json`. Restart Cursor and enable the **wyze-forum** server under Settings → Tools & MCP.

## Run locally

```bash
npm install
npm run build
node dist/index.js
```

(Stdio transport; Cursor launches this automatically.)

## Source

- Forum: https://forums.wyze.com/latest
- Discourse public API: `/latest.json`, `/t/{id}.json`
