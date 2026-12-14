// Defence in depth. React already escapes everything it renders and the CSP blocks injected
// scripts; this stops markup and invisible trickery from being stored in the first place.

/** Control characters (except tab and new lines), zero-width characters and text-direction overrides. */
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​‎‏‪-‮⁠⁦-⁩﻿]/g;

// Browsers send form line breaks as CRLF; storing one style keeps "has this text changed?" honest.
export const clean = (value: string) => value.normalize("NFC").replace(/\r\n?/g, "\n").replace(INVISIBLE, "");

/** HTML tags, comments and script-style links. "size < 10" and "5 > 3" are fine. */
const MARKUP = /<\/?[a-z!?][^>]*>?|\b(javascript|vbscript)\s*:|\bdata\s*:\s*text\/html/i;

export const hasMarkup = (value: string) => MARKUP.test(value);
