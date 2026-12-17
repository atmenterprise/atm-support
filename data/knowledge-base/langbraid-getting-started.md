---
title: "LangBraid: requirements and first steps"
product: langbraid
summary: What you need to build LangBraid and where to start.
updated: 2026-12-17
---

LangBraid is a Java framework for building LLM agents that can pause for approval, resume after a crash, and be tested without calling a model.

## Requirements

- Java 21 or later
- Maven 3.9 or later
- Docker, to run the PostgreSQL tests (they're skipped without it)

## Build

```sh
mvn install
```

This builds every module and runs the tests, including the provider contract tests, which replay recorded traffic and need no network or API keys.

## Status

LangBraid is in early development. The API may change between releases, so tell us the version or commit you're on when you report a problem.

See the [LangBraid documentation](https://langbraid-docs.appsthatmatter.uk) for the quickstart and guides.
