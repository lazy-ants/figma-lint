# Security policy

## Supported versions

The latest release receives security fixes.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**.

Include the version, what you ran and what happened. You can expect an acknowledgement within a few working days.

## What counts

`figma-lint` handles a Figma access token and untrusted file content, and it can be driven by an AI assistant. These are security relevant:

- **Token exposure.** The token appearing in output, an error message, a log line, a report or a process argument list. It is read from `FIGMA_TOKEN` only.
- **Token sent to the wrong place.** Any request that carries the token to a host other than `api.figma.com`, including through redirects or a crafted link.
- **Writes.** Any path by which the CLI or the MCP server changes a Figma file or the local file system. Both are meant to be read-only.
- **Resource limits.** Input that makes the tool use unbounded memory or time: huge or deeply nested files, oversized MCP messages, patterns in `ignore` or layer names that hang matching.
- **Output injection.** Layer names or text from a file that break out of the Markdown report, or that make a tool result look like an instruction to the model. Names are escaped, but report any way around it.
- **MCP protocol handling.** Messages that crash the server, or tools that run with arguments that should have been rejected.

## Out of scope

- A person who can edit the Figma file writing misleading text into it. Treat files from unknown people as untrusted input to any assistant.
- Anything that needs the token to be known to the attacker.
- Findings that are wrong, or missed. Report them as ordinary bugs, with a minimal fixture.
