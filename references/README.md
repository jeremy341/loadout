# Pinned source references

Each repository is a Git submodule pinned to a reviewed commit. The LOADOUT parent records the remote and commit pointer; source files stay inside the submodule and are not copied into LOADOUT. Reference-only does not grant permission to reuse code, text, or media.

| Folder | Source role | Pinned commit | License / use boundary |
|---|---|---|---|
| [`pixl/`](pixl/) | Primary engineering reference for the landing app | `ac9f0b46ac594be3a7fd712851408311662ce544` | MIT; preserve notice and attribution. |
| [`ysws-template/`](ysws-template/) | YSWS operations and infrastructure reference | `1ac191fa5eee1e57983b29ab7101f700c166e207` | No reuse license identified; do not vendor its implementation. |
| [`stardance/`](stardance/) | Peer review, scoring, virality, and community-poll reference | `5b6bfb86462e0edc68592d6985168d09543f00d5` | No reuse license identified; do not vendor its implementation. |
| [`stasis/`](stasis/) | Hack Club hardware hackathon and event-program reference | `7a230ced9ad793f0ad4cda30a7d71c02a58da6b6` | No LICENSE file or GitHub license metadata found at this pin. Reference-only; obtain permission before reusing code or media. |

## Initialize the references

From a fresh clone, run:

```powershell
git submodule update --init
```

CI checks these pins against `docs/source-audit/reference-pins.tsv` and `.gitmodules` (`.github/scripts/check-reference-pins.sh`), so a pin changed in only one place fails the build.

Do not initialize recursively. Stardance has a nested `secrets` submodule whose remote was unavailable at the audited pin. The Stasis pin has no `.gitmodules` file. The source audit records exact pins and permission findings in the source bases section of [`reference-audits.md`](../docs/source-audit/reference-audits.md) and [`decisions.md`](../docs/source-audit/DECISIONS.md).
