# Changelog

All notable AIRMAX changes will be recorded in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and AIRMAX release versions follow Semantic Versioning. A changelog entry is
release evidence, not authorization to tag, publish, promote, or deploy.

## [Unreleased]

### Added

- Release management foundation: version and tag policy, release RACI,
  approval templates, promotion lifecycle, rollback governance, and release
  validation controls.

### Changed

- Release manifest metadata now distinguishes foundation evidence from an
  approved or promoted production release.

### Security

- Release validation fails closed when release identity or governance metadata
  is inconsistent and does not consume production credentials.

[Unreleased]: https://github.com/MuhammadSaadSheikh/Airmax_App/compare/main...HEAD
