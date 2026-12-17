---
title: "Koonj: collect diagnostics before you report a problem"
product: koonj
summary: The commands and details that help us diagnose a Koonj install.
updated: 2026-12-17
---

Most Koonj reports need the same few details. Collecting them first usually means we can start on the problem straight away.

## Versions and platform

- The Koonj release and, if you use it, the CLI version from `koonj --version`.
- Your operating system, Docker and Compose versions, and storage provider.

## Health and status

Run these and attach the output:

```sh
koonj doctor --json
koonj status --json
```

If you deployed with Docker Compose rather than the CLI, attach `docker compose ps` instead.

## Logs

Include the relevant lines from the service that failed:

```sh
koonj logs <service>
```

The CLI redacts the secrets it knows about, but logs from other tools may still contain them. Remove passwords, tokens, access keys, and internal hostnames before you paste anything.

## More help

The [Koonj documentation](https://koonj-docs.appsthatmatter.uk) has an FAQ and troubleshooting guides for sign-in, storage, transfer, and installer problems.
