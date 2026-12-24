# Extension Publish

A GitHub Action to upload and publish browser extensions to the Chrome Web Store, Firefox Add-ons, Edge Add-ons, and the App Store (Safari).

[![Checks](https://img.shields.io/github/actions/workflow/status/creeperkatze/extension-publish/ci.yml?branch=main&label=checks)](https://github.com/creeperkatze/extension-publish/actions/workflows/ci.yml)
![GitHub Issues](https://img.shields.io/github/issues/creeperkatze/extension-publish)
![GitHub Pull Requests](https://img.shields.io/github/issues-pr/creeperkatze/extension-publish)
![GitHub Repo stars](https://img.shields.io/github/stars/creeperkatze/extension-publish?style=flat)

## 🚀 Usage

```yaml
- uses: creeperkatze/extension-publish@v1
  with:
    # Chrome Web Store
    chrome-client-id: ${{ secrets.CHROME_CLIENT_ID }}
    chrome-client-secret: ${{ secrets.CHROME_CLIENT_SECRET }}
    chrome-refresh-token: ${{ secrets.CHROME_REFRESH_TOKEN }}
    chrome-publisher-id: ${{ secrets.CHROME_PUBLISHER_ID }}
    chrome-extension-id: ${{ secrets.CHROME_EXTENSION_ID }}
    chrome-zip-path: ./extension.zip

    # Firefox Add-ons
    firefox-api-key: ${{ secrets.FIREFOX_API_KEY }}
    firefox-api-secret: ${{ secrets.FIREFOX_API_SECRET }}
    firefox-extension-id: ${{ secrets.FIREFOX_EXTENSION_ID }}
    firefox-xpi-path: ./extension.zip
    firefox-license: MPL-2.0

    # Edge Add-ons
    edge-api-key: ${{ secrets.EDGE_API_KEY }}
    edge-client-id: ${{ secrets.EDGE_CLIENT_ID }}
    edge-product-id: ${{ secrets.EDGE_PRODUCT_ID }}
    edge-zip-path: ./extension.zip

    # Safari (App Store)
    safari-api-key-id: ${{ secrets.SAFARI_API_KEY_ID }}
    safari-api-issuer-id: ${{ secrets.SAFARI_API_ISSUER_ID }}
    safari-api-private-key: ${{ secrets.SAFARI_API_PRIVATE_KEY }}
    safari-app-id: ${{ secrets.SAFARI_APP_ID }}
    safari-package-path: ./extension.pkg
    safari-build-number: ${{ github.run_number }}
    safari-release-notes: Bug fixes and improvements
```

All stores are optional, only the stores with provided inputs will run.

## ⚙️ Store Setup

### Chrome Web Store

1. Go to the [Google Cloud Console](https://console.cloud.google.com) and create or open a project.
2. Enable the **Chrome Web Store API** under APIs & Services.
3. Go to **APIs & Services > Credentials**, create an **OAuth 2.0 Client ID** (type: Web application), and add `https://developers.google.com/oauthplayground` as an authorized redirect URI.
4. Note the **Client ID** and **Client Secret**.
5. Open [OAuth Playground](https://developers.google.com/oauthplayground), click the settings gear, enable **Use your own OAuth credentials**, and enter your Client ID and Secret.
6. In Step 1, enter the scope `https://www.googleapis.com/auth/chromewebstore` and authorize.
7. In Step 2, exchange the authorization code for tokens, note the **Refresh Token**.
8. Open the [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole), go to **Publisher > Settings** to find your **Publisher ID**, and open your extension to find its **Extension ID**.

| Secret                 | Where to find it                                   |
| ---------------------- | -------------------------------------------------- |
| `CHROME_CLIENT_ID`     | Google Cloud Console > Credentials                 |
| `CHROME_CLIENT_SECRET` | Google Cloud Console > Credentials                 |
| `CHROME_REFRESH_TOKEN` | OAuth Playground Step 2                            |
| `CHROME_PUBLISHER_ID`  | Chrome Developer Dashboard > Publisher > Settings  |
| `CHROME_EXTENSION_ID`  | Chrome Developer Dashboard > your extension's page |

---

### Firefox Add-ons

1. Sign in to [addons.mozilla.org](https://addons.mozilla.org).
2. Go to [API Credentials](https://addons.mozilla.org/developers/addon/api/key/).
3. Click **Generate new credentials**, note the **JWT issuer** (API key) and **JWT secret** (API secret).
4. Your **Extension ID** is the add-on ID, slug, or GUID shown in the add-on's developer page (e.g. `{your-addon@example.com}`).

| Secret                 | Where to find it                   |
| ---------------------- | ---------------------------------- |
| `FIREFOX_API_KEY`      | AMO > API Credentials > JWT issuer |
| `FIREFOX_API_SECRET`   | AMO > API Credentials > JWT secret |
| `FIREFOX_EXTENSION_ID` | AMO > your add-on > developer page |

---

### Edge Add-ons

1. Sign in to [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge).
2. Under **Microsoft Edge**, select **Publish API**.
3. Click **Create API credentials**, note the **Client ID** and **API Key**.
4. To find your **Product ID**, open your extension in Partner Center and copy the GUID from the URL or the **Extension identity** section.

| Secret            | Where to find it                                     |
| ----------------- | ---------------------------------------------------- |
| `EDGE_API_KEY`    | Partner Center > Publish API                         |
| `EDGE_CLIENT_ID`  | Partner Center > Publish API                         |
| `EDGE_PRODUCT_ID` | Partner Center > your extension > Extension identity |

---

### Safari (App Store)

Safari extensions are distributed inside an app, so this action needs a signed `.pkg` (macOS) or `.ipa` (iOS) instead of a `.zip`. Build it on a macOS runner with [`xcrun safari-web-extension-packager`](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari) and `xcodebuild`. The upload itself works on any runner. To publish for both platforms, use the action once per file.

1. Create an app record in [App Store Connect](https://appstoreconnect.apple.com/apps) and fill in the required metadata.
2. Go to **Users and Access > Integrations > App Store Connect API** and generate a team key with the **App Manager** role.
3. Note the **Issuer ID** and **Key ID**, and download the `.p8` file. It can only be downloaded once.
4. Open your app and go to **App Information** to find its **Apple ID**.
5. Set `ITSAppUsesNonExemptEncryption` in the app's `Info.plist`, otherwise you have to answer the export compliance question in App Store Connect before a build can be submitted.

| Secret                   | Where to find it                                          |
| ------------------------ | --------------------------------------------------------- |
| `SAFARI_API_KEY_ID`      | App Store Connect > Users and Access > Integrations       |
| `SAFARI_API_ISSUER_ID`   | App Store Connect > Users and Access > Integrations       |
| `SAFARI_API_PRIVATE_KEY` | Contents of the downloaded `.p8` file                     |
| `SAFARI_APP_ID`          | App Store Connect > your app > App Information > Apple ID |

## 📥 Inputs

### Global

| Input          | Required | Default        | Description                                                                              |
| -------------- | -------- | -------------- | ---------------------------------------------------------------------------------------- |
| `version-file` | No       | `package.json` | JSON file with a top-level `version` value, used to replace `{version}` in archive paths |

### Chrome Web Store

| Input                      | Required | Default           | Description                                                                                   |
| -------------------------- | -------- | ----------------- | --------------------------------------------------------------------------------------------- |
| `chrome-client-id`         | Yes      | -                 | OAuth2 client ID                                                                              |
| `chrome-client-secret`     | Yes      | -                 | OAuth2 client secret                                                                          |
| `chrome-refresh-token`     | Yes      | -                 | Long-lived refresh token                                                                      |
| `chrome-publisher-id`      | Yes      | -                 | Publisher ID from the developer dashboard                                                     |
| `chrome-extension-id`      | Yes      | -                 | Extension item ID                                                                             |
| `chrome-zip-path`          | Yes      | -                 | Path to the `.zip` to upload.<br>`{version}` is replaced with the version from `version-file` |
| `chrome-publish`           | No       | `true`            | Set to `false` to upload without publishing                                                   |
| `chrome-publish-type`      | No       | `DEFAULT_PUBLISH` | `DEFAULT_PUBLISH` or `STAGED_PUBLISH`                                                         |
| `chrome-deploy-percentage` | No       | -                 | Rollout percentage for `STAGED_PUBLISH` (0–100)                                               |
| `chrome-skip-review`       | No       | `false`           | Attempt to bypass review if eligible                                                          |

### Firefox Add-ons

| Input                           | Required | Default  | Description                                                                                                                        |
| ------------------------------- | -------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `firefox-api-key`               | Yes      | -        | AMO JWT issuer (API key)                                                                                                           |
| `firefox-api-secret`            | Yes      | -        | AMO JWT secret                                                                                                                     |
| `firefox-extension-id`          | Yes      | -        | Add-on ID, slug, or GUID                                                                                                           |
| `firefox-xpi-path`              | Yes      | -        | Path to the `.xpi` or `.zip` to upload.<br>`{version}` is replaced with the version from `version-file`                            |
| `firefox-channel`               | No       | `listed` | `listed` or `unlisted`                                                                                                             |
| `firefox-license`               | No       | -        | License slug (e.g. `MPL-2.0`, `MIT`). See [valid license slugs](https://mozilla.github.io/addons-server/topics/api/licenses.html). |
| `firefox-approval-notes`        | No       | -        | Internal notes for Mozilla reviewers                                                                                               |
| `firefox-release-notes`         | No       | -        | Release notes (plain string or `{"en-US":"..."}` JSON)                                                                             |
| `firefox-compatibility-firefox` | No       | -        | Firefox desktop compatibility: `true` (all versions), `109.0` (min only), or `109.0, 120.0` (min, max)                             |
| `firefox-compatibility-android` | No       | -        | Firefox for Android compatibility: `true` (all versions), `113.0` (min only), or `113.0, 120.0` (min, max)                         |

### Edge Add-ons

| Input             | Required | Default | Description                                                                                   |
| ----------------- | -------- | ------- | --------------------------------------------------------------------------------------------- |
| `edge-api-key`    | Yes      | -       | API key from Partner Center                                                                   |
| `edge-client-id`  | Yes      | -       | Client ID from Partner Center                                                                 |
| `edge-product-id` | Yes      | -       | Product ID GUID                                                                               |
| `edge-zip-path`   | Yes      | -       | Path to the `.zip` to upload.<br>`{version}` is replaced with the version from `version-file` |
| `edge-publish`    | No       | `true`  | Set to `false` to upload without publishing                                                   |
| `edge-notes`      | No       | -       | Certification notes for Microsoft reviewers                                                   |

### Safari (App Store)

| Input                    | Required | Default                     | Description                                                                                                                  |
| ------------------------ | -------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `safari-api-key-id`      | Yes      | -                           | App Store Connect API key ID                                                                                                 |
| `safari-api-issuer-id`   | Yes      | -                           | App Store Connect API issuer ID                                                                                              |
| `safari-api-private-key` | Yes      | -                           | Contents of the `.p8` private key                                                                                            |
| `safari-app-id`          | Yes      | -                           | Numeric Apple ID of the app                                                                                                  |
| `safari-package-path`    | Yes      | -                           | Path to the signed `.pkg` (macOS) or `.ipa` (iOS) to upload.<br>`{version}` is replaced with the version from `version-file` |
| `safari-build-number`    | Yes      | -                           | Must match the package's `CFBundleVersion` and be unique for each upload. If the build already exists, the upload is skipped |
| `safari-version`         | No       | version from `version-file` | Must match the package's `CFBundleShortVersionString`                                                                        |
| `safari-publish`         | No       | `true`                      | Set to `false` to upload without submitting for review                                                                       |
| `safari-release-notes`   | No       | -                           | "What's New" text (plain string or `{"en-US":"..."}` JSON). Required for updates, ignored for the first version              |

## 📤 Outputs

| Output                      | Store   | Description                                                |
| --------------------------- | ------- | ---------------------------------------------------------- |
| `chrome-upload-state`       | Chrome  | Upload state (`SUCCESS`, `FAILURE`, `IN_PROGRESS`, …)      |
| `chrome-crx-version`        | Chrome  | Version from the uploaded manifest                         |
| `chrome-publish-state`      | Chrome  | Submission state after publish                             |
| `chrome-item-id`            | Chrome  | Extension item ID echoed from the API                      |
| `firefox-upload-uuid`       | Firefox | UUID of the uploaded file                                  |
| `firefox-version-id`        | Firefox | Numeric ID of the new version                              |
| `firefox-version-state`     | Firefox | Review state of the new version                            |
| `edge-upload-operation-id`  | Edge    | Operation ID from the upload step                          |
| `edge-upload-status`        | Edge    | Upload status (`Succeeded`, `Failed`, `InProgress`)        |
| `edge-publish-operation-id` | Edge    | Operation ID from the publish step                         |
| `edge-publish-status`       | Edge    | Publish status (`Succeeded`, `Failed`, `InProgress`)       |
| `safari-upload-id`          | Safari  | ID of the build upload                                     |
| `safari-upload-state`       | Safari  | Upload state (`COMPLETE`, `FAILED`)                        |
| `safari-build-id`           | Safari  | ID of the processed build                                  |
| `safari-version-id`         | Safari  | ID of the App Store version                                |
| `safari-review-state`       | Safari  | State of the review submission (e.g. `WAITING_FOR_REVIEW`) |

## 📜 License

MIT
