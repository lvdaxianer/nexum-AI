# API reference

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja-JP.md) · [한국어](README.ko-KR.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [繁體中文](README.zh-TW.md)

This directory documents the public Nexum HTTP/SSE contract: resources,
parameters, responses, errors, authentication, and event semantics. Start with
the [Nexum Runtime API](nexum.md).

For a beginner path, read the [documentation hub](../docs/README.md) and the
[complete Agent tutorial](../docs/examples/full-stack-chat.md) first. For UI
behavior, also read [interaction protocol](../docs/ui/interaction-protocol.md),
[UI states](../docs/ui/states.md), [Session](../docs/capabilities/session.md),
and [Events](../docs/capabilities/events.md).

The protocol package defines the authoritative schemas; this directory explains
how an HTTP/SSE caller uses them. The public installation is still one compiled
`nexum` package.

The experimental runtime API also exposes parent-scoped subagent control. It
returns caller-safe child summaries and uses the parent Session SSE stream for
ordered `subagent.*` lifecycle events; child message history remains a separate
Session resource.
