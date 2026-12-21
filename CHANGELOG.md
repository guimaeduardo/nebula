# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0-beta.1] - 2026-12-21

### Added
- Optional vivid color selection for Kanban cards (with an explicit "No color" option), preserving backwards compatibility with existing boards.
- Automatic WCAG-compliant text, link, wikilink, tag, counter, and drag-handle contrast based on each card color's polarity.
- Accessible card color selector in the card editor with full `pt-BR` and `en` i18n parity.
- Automated tests covering Kanban card color parsing, fallback behavior, contrast polarity, and CSS token coverage.

### Changed
- Updated theme display labels to the spatial naming set across `pt-BR` and `en` (`Vácuo/Void`, `Zenite/Zenith`, `Abismo/Abyss`, `Esmeralda/Emerald`, `Marte/Mars`, `Supernova/Supernova`) without changing persisted theme IDs.
