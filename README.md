# adapt2us-bible-mcp

**Scripture for your AI assistant.** An MCP (Model Context Protocol) server
that gives Claude, ChatGPT, Cursor, VS Code and any MCP client real Bible
tools — no API key, MIT licensed, by [ADAPT2US](https://adapt2us.com).

Most Bible MCP servers ship one translation and exact references only.
This one understands how people actually type and speak:

- **Forgiving references** — typos (`jhon 3:16`), spoken forms
  (`John three sixteen`, `first john 2`), abbreviations (`Jn 3:16`),
  ranges (`Romans 8:28-30`), whole chapters (`Psalm 23`)
- **11 full versions** — WEB, BSB, MSB, FBV, BBE, ULB, LSV, KJV, ASV,
  YLT, DBY (all public-domain / open-licensed, with attribution)
- **Full-text search** — "verses about faith", phrase lookup, per-book
- **Verse of the day**, book list, version list

Text is served live from [bible.adapt2us.com](https://bible.adapt2us.com),
the ADAPT2US Bible reader and ministry platform.

## Quick start

### Claude Code

```bash
claude mcp add bible -- npx -y adapt2us-bible-mcp
```

### Cursor / VS Code / Claude Desktop

Add to your MCP config (`.cursor/mcp.json`, `.vscode/mcp.json`, or
`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "bible": {
      "command": "npx",
      "args": ["-y", "adapt2us-bible-mcp"]
    }
  }
}
```

Then ask: *"What does John three sixteen say in the KJV?"*,
*"Find verses about faith in Romans"*, *"Read Psalm 23"*.

## Tools

| Tool | What it does |
| --- | --- |
| `get_passage` | Passage text by forgiving reference, any of 11 versions |
| `search_scripture` | Full-text search, optional book filter |
| `parse_reference` | Normalize a reference without fetching text |
| `list_books` | All 66 books with chapter counts |
| `list_versions` | Available versions |
| `verse_of_the_day` | Daily rotating verse |
| `setup_guide` | Install snippet per MCP client |
| `openapi_discovery` | Bundled OpenAPI 3.1 (verified public GETs only) |
| `mcp_discovery` | Registry metadata, safety model, related packages |

9 tools, all read-only (`readOnlyHint`), no API key — bring your own
MCP client/model. Also resources (`bible://versions`,
`bible://openapi.json`, `bible://setup`) and prompts (`bible_study`,
`verse_reflection`). `search_scripture` accepts a `limit`.

## Configuration

- `ADAPT2US_BIBLE_API` — override the API base (default
  `https://bible.adapt2us.com`). Point it at your own ADAPT2US Bible
  deployment if you self-host.

## Related packages

- [`adapt2us-bible-ref`](https://www.npmjs.com/package/adapt2us-bible-ref) — the reference parser
- [`adapt2us-bible-search`](https://www.npmjs.com/package/adapt2us-bible-search) — offline verse search
- [`adapt2us-mcp`](https://www.npmjs.com/package/adapt2us-mcp) — the full ADAPT2US platform connector
- [`adapt2us-agent-connector`](https://www.npmjs.com/package/adapt2us-agent-connector) — minimal agent tool registry

## License

MIT. Scripture text remains under each version's own public-domain /
open license, with attribution returned by the API.
