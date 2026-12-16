# Sign-in email templates

Paste these into Supabase → Authentication → Emails → Templates (launch polish B8).
Images load from `https://jom.global`, so the domain must be live.

| Supabase template | Subject | Body |
|---|---|---|
| Confirm signup | `Welcome to Jom: confirm your email` | `confirm-signup.html` |
| Magic link | `Your Jom sign-in link` | `magic-link.html` |

`{{ .ConfirmationURL }}` and `{{ .Email }}` are filled in by Supabase. Keep them as they are.
