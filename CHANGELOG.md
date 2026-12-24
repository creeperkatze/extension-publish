# Changelog

## [Unreleased]

## [1.2.0] - 2026-12-24

### Added

- Experimental support for publishing Safari extensions to the App Store, using a signed `.pkg` or `.ipa` file. See the [setup steps](https://github.com/creeperkatze/extension-publish#safari-app-store).

### Changed

- Updated dependencies.

## [1.1.1] - 2026-10-31

### Fixed

- Fixed stale license fields.

## [1.1.0] - 2026-10-31

### Added

- `{version}` placeholder in `chrome-zip-path`, `firefox-xpi-path`, and `edge-zip-path`. It is replaced with the `version` field from a JSON file, so archive names like `./build/my-extension-{version}.zip` no longer need to be hardcoded ([#6](https://github.com/creeperkatze/extension-publish/pull/6) by @Araxeus).
- `version-file` input to choose which JSON file the version is read from. Defaults to `package.json`.

### Changed

- Documented the valid Firefox license slugs, with a link to the AMO license list ([#10](https://github.com/creeperkatze/extension-publish/pull/10) by @SocksTheWolf).
- Clarified the input and output descriptions: which inputs are required, how release notes and Android compatibility behave, and the possible status values.

## [1.0.12] - 2026-09-14

### Changed

- Updated the actions core dependency.

## [1.0.11] - 2026-09-14

### Changed

- Updated the license from AGPL-3.0 to MIT.

## [1.0.10] - 2026-07-11

### Added

- Added a build summary.

## [1.0.9] - 2026-06-28

### Fixed

- Chrome uploads no longer fail when the Chrome Web Store returns `SUCCEEDED` as the upload state.

## [1.0.8] - 2026-06-06

### Changed

- Setting only `firefox-compatibility-android` now also marks all Firefox desktop versions as supported.

## [1.0.7] - 2026-06-06

### Changed

- Replaced the `-min` and `-max` Firefox compatibility inputs with `firefox-compatibility-firefox` and `firefox-compatibility-android`. Both accept `true`, a minimum version, or a range.

## [1.0.6] - 2026-06-04

### Changed

- Improved logging consistency.

## [1.0.5] - 2026-05-27

Initial release.

[Unreleased]: https://github.com/creeperkatze/extension-publish/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/creeperkatze/extension-publish/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/creeperkatze/extension-publish/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/creeperkatze/extension-publish/compare/v1.0.12...v1.1.0
[1.0.12]: https://github.com/creeperkatze/extension-publish/compare/v1.0.11...v1.0.12
[1.0.11]: https://github.com/creeperkatze/extension-publish/compare/v1.0.10...v1.0.11
[1.0.10]: https://github.com/creeperkatze/extension-publish/compare/v1.0.9...v1.0.10
[1.0.9]: https://github.com/creeperkatze/extension-publish/compare/v1.0.8...v1.0.9
[1.0.8]: https://github.com/creeperkatze/extension-publish/compare/v1.0.7...v1.0.8
[1.0.7]: https://github.com/creeperkatze/extension-publish/compare/v1.0.6...v1.0.7
[1.0.6]: https://github.com/creeperkatze/extension-publish/compare/v1.0.5...v1.0.6
[1.0.5]: https://github.com/creeperkatze/extension-publish/releases/tag/v1.0.5
