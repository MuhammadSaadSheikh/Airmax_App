# Pull Request CI Foundation

## Purpose

The `Pull Request CI` workflow is a validation-only merge gate for pull requests targeting
`main`. It does not deploy applications, connect to production databases, publish artifacts,
sign mobile releases, or consume repository or environment secrets.

## Required checks

| Check                         | Validation boundary                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| CI policy                     | Trigger, permission, action pin, credential, deployment, and toolchain policy         |
| Mobile checks                 | Lockfile install, TypeScript, ESLint, and Jest                                        |
| Backend checks                | TypeScript, ESLint, Prettier, Prisma validation/generation, build, and Node tests     |
| Admin checks                  | TypeScript, ESLint, and production-mode Next.js build with a non-routable example URL |
| Android staging release build | Non-production staging release compilation without production signing credentials     |
| iOS simulator build           | Debug simulator compilation with code signing explicitly disabled                     |

Each job has a timeout. Superseded runs for the same pull request are cancelled.

## Security boundary

- Workflow permissions are limited to `contents: read`.
- Checkout credentials are not persisted.
- Every external action is allowlisted and pinned to a full commit SHA.
- Package installation is lockfile-only through `npm ci`, Bundler, and CocoaPods deployment
  mode.
- Backend Prisma validation uses a syntactically valid local CI URL and does not start or
  connect to a database.
- Android CI builds `stagingRelease`; production signing variables are not available.
- iOS CI uses a generic simulator destination and `CODE_SIGNING_ALLOWED=NO`.
- A repository policy test rejects privileged triggers, write permissions, secret references,
  movable action tags, and database deployment commands.

## Reproducible toolchain

- Node.js: `.nvmrc`
- npm: `packageManager` metadata in each JavaScript package
- Ruby: `.ruby-version` plus the Bundler version in `Gemfile.lock`
- Java: `.java-version`
- Gradle: checked-in wrapper and checksum configuration
- CocoaPods: `Gemfile.lock` and `ios/Podfile.lock`

The GitHub-hosted runner images are versioned (`ubuntu-24.04` and `macos-15-intel`). Xcode
patch updates within the macOS runner image remain controlled by GitHub and are printed in CI
logs for traceability.

## Local validation

From the repository root:

```bash
npm ci
npm run ci:policy
npm run ci:mobile

npm --prefix server ci
DATABASE_URL=postgresql://airmax_ci:airmax_ci@localhost:5432/airmax_ci \
  npm --prefix server run ci:check

npm --prefix admin ci
AIRMAX_API_URL=https://api.example.invalid/api/v1 npm --prefix admin run ci:check

npm run android:ci
```

The iOS equivalent requires macOS, Xcode, Ruby, Bundler, and CocoaPods:

```bash
bundle install
bundle exec pod install --project-directory=ios --deployment
xcodebuild \
  -workspace ios/Airmax.xcworkspace \
  -scheme Airmax \
  -configuration Debug \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  CODE_SIGNING_ALLOWED=NO \
  build
```

## Repository settings required outside source control

Configure branch protection for `main` after the workflow has run once:

1. Require all six checks listed above before merge.
2. Require the branch to be up to date before merge.
3. Require pull-request review and resolved conversations.
4. Restrict force pushes, deletion, and bypass permissions.

These settings cannot be enforced by repository files alone and must be verified in GitHub.

## Deferred gates

- Mobile and admin Prettier enforcement waits for a dedicated formatting-debt cleanup.
- Dependency advisory submission, secret scanning, SAST, and production provenance
  attestations require separate security/privacy approval and configuration. SBOM generation is
  owned by the separate manual Artifact Foundation workflow and remains outside pull-request CI.
- Production Android/iOS signing, store artifacts, deployments, and database migration commands
  remain outside pull-request CI.
