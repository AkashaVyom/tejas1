# Security

- Passwords: PBKDF2-SHA-256, 600,000 rounds, own salt. Sessions: random tokens, stored only as a hash, in an `HttpOnly`, `SameSite=Lax`, `Secure` cookie.
- Login, sign-up, recovery, invitations, codes and AI are limited per person or network.
- Every request checks the role again: owner, editor, commenter, viewer. When somebody's role changes, their connection is closed at once.
- Viewers and the live audience never receive speaker notes. The audience does not receive hidden slides.
- Everything that goes into a deck passes `shared/clean.ts`: unknown fields are dropped, sizes are limited, links must be http(s), mail or phone.
- Text is stored as data and drawn by React, never as HTML. A content security policy allows no foreign scripts.

## Good to know

- Pictures have long random addresses. Whoever has the address of a picture can see it, as with a shared photo link.
- Tejas sends no emails, so email addresses are not verified. The recovery code on the account page is the only way back in after a lost password.
- Limits: 8 MB per picture, 80 MB of pictures per deck, 400 slides, 500 decks per person.
