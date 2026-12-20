# Security

## Reporting a problem

Please report security problems at https://www.twosistech.com/support and choose a subject that says it is a security report. Don't put secrets or other people's data in the report, and please don't open a public issue before there is a fix.

## How the plugin is protected

- **No dependencies and no build output.** It uses only Node.js built-ins. The files in `lib/engine` are the VS Code extension's source with the type annotations removed.
- **It runs no other programs.** There is no shell, `eval` or downloaded code.
- **One fixed address.** It contacts only `https://www.twosistech.com`, refuses redirects, and has time and size limits. No setting or environment variable can change the address.
- **Connecting without showing a secret.** The plugin makes a random 256-bit secret and puts only its SHA-256 hash in the link. You sign in on the website and type a short code to approve that hash. The plugin then exchanges the secret once for a licence. The link works for 10 minutes.
- **Signed licences.** Licences are ES256 tokens, checked on your computer for signature, issuer, audience, device and expiry date.
- **Payment stays in the browser.** Paddle handles it. The plugin has no tool that can buy anything.
- **Local file.** The licence file is readable only by your user on macOS and Linux. On Windows it has the protection of your user folder.
- **The guard can't loosen permissions.** It can ask or block, and never approves. If it is on and can't check a call, it asks you.

## Known limits

The licence check runs on your own computer, so it can't stop someone who changes the code. The guard and the secret masking use patterns: they catch common cases and don't replace least-privilege credentials or a container.
