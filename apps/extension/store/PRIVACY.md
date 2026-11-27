# Gapline token: privacy policy

Gapline token is a browser extension for people who run their own Gapline server (a dashboard for
Formula 1 live timing). It hands that server the user's F1 TV token, so the server can show live
car positions and telemetry.

## What it reads

Only the `login-session` cookie of formula1.com: the user's own sign-in there, which holds their F1
TV subscription token. It reads no other cookies, no pages and no browsing history. It does not see
the user's F1 password unless the user saves it in the extension's settings for signing in by
itself (see below); otherwise the user signs in on F1's own website.

## Signing in by itself (optional)

If the user saves their F1 TV email and password in the extension's settings, the extension signs
in on formula1.com for them when their server's token is about to run out: it removes the old
`login-session` cookie, opens formula1.com in a background tab, follows its Sign In link to F1's sign-in pages
(id.formula1.com), fills in
the email and password there and sends the form. The email and password are typed only into F1's
own sign-in page and go nowhere else, not to the user's server either. **Forget** in the settings
removes them.

## Where it goes

To one place only: the address of the Gapline server the user enters in the extension's settings,
together with that server's admin token, which the user enters too. That server is the user's own.
Nothing goes to the extension's author or to anyone else. There is no analytics, no tracking and no
advertising.

## What it keeps

In the browser's extension storage, on the user's computer: the server's address, its admin token,
when the token was last sent, and, only if the user saved them, their F1 TV email and password and
when the extension last signed in. Removing the extension removes them.

## Selling and sharing

The data is not sold, not shared with anyone, not used for anything but handing the token to the
user's own server, and not used to judge creditworthiness or for lending.

## Changes

A change to this policy is published with the version of the extension that brings it.
