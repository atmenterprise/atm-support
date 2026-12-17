---
title: "Koonj: Copy or Purge when you archive"
product: koonj
summary: The difference between the two archive modes, and how Koonj checks a file arrived intact.
updated: 2026-12-17
---

When you archive a file, Koonj offers two modes.

- **Copy** uploads and verifies the file, and leaves the original where it is.
- **Purge** does the same, then replaces the verified source file with a small archive link to free disk space. Purge needs the `TRANSFER_PURGE` permission, which only administrators have by default.

## How a transfer is verified

Koonj computes SHA-256 checksums for the source and the destination of each transfer and records them in the file's lineage. The console marks a transfer **Verified** when they match. A Purge only replaces the source after a verified archive.

## Does a scan copy my files?

No. A scan records metadata, such as path, size, timestamps, and attributes. File contents move only when you run an archive or a recall.
