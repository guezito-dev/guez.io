'use strict';

/**
 * ReDoS guards for the news display path (lot news-enhance-redos-20261028).
 *
 * Regexes of the form  OPENER [\s\S]*? CLOSER  (lazy body, no lookaround after CLOSER)
 * rescan to EOF from every OPENER that has no CLOSER after it: O(n²) on a body made of
 * "<a …>" / "[spoiler]" × N with nothing closing them.
 *
 * No match of such a regex can end past the end of the last CLOSER occurrence, so
 * running it on that prefix only (and appending the untouched tail) gives byte-identical
 * output while the tail openers are never scanned. Callers must not use `$'` in the
 * replacement nor the whole-string callback argument (none of the call sites do).
 */

/** End index of the last `closeRe` match in `s` (0 when there is none). */
function endOfLast(s, closeRe) {
  const flags = closeRe.flags.includes('g') ? closeRe.flags : `${closeRe.flags}g`;
  const re = new RegExp(closeRe.source, flags);
  let end = 0;
  let m;
  while ((m = re.exec(s))) {
    end = re.lastIndex;
    if (m[0] === '') re.lastIndex += 1;
  }
  return end;
}

/** Prefix of `s` that can contain every match ending with `closeRe`. */
function headUpToLast(closeRe, s) {
  const str = String(s);
  return str.slice(0, endOfLast(str, closeRe));
}

// Dev only: NEWS_REDOS_ASSERT=1 re-runs every call with plain String#replace and throws on any
// difference (callbacks then run twice). Off unless the variable is set, so prod behaviour is unchanged.
const ASSERT = process.env.NEWS_REDOS_ASSERT === '1';

/**
 * `s.replace(re, repl)` restricted to the prefix of `s` that ends with the last `closeRe` match:
 * same output, linear on unclosed openers.
 *
 * Rules for every call site (otherwise the output silently changes):
 *  1. Every match of `re` ends with a match of `closeRe` (the closer is the regex tail, including
 *     any greedy trailing part such as `\s*` or `(?:\s*<\/p>)?`); no optional closer.
 *  2. Same case flag as `re` (`i` on both when `re` has it); `closeRe` must not match across a
 *     shorter overlapping occurrence (non-overlapping global scan).
 *  3. No `$`, `\b`-sensitive end, or lookahead after the closer in `re` (the cut moves "end of
 *     input"), unless `closeRe` itself carries it (` in the fight\b`).
 *  4. A replacement callback must not use the offset or whole-string arguments; a string
 *     replacement must not use `$'`.
 * @param {RegExp} closeRe  closer (global or not; the scan is global)
 * @param {string} s
 * @param {RegExp} re       the regex `s.replace` would have used (global or not)
 * @param {string|Function} repl
 * @returns {string}
 */
function replaceUpToLast(closeRe, s, re, repl) {
  const str = String(s);
  const cut = endOfLast(str, closeRe);
  const out = cut === str.length ? str.replace(re, repl) : str.slice(0, cut).replace(re, repl) + str.slice(cut);
  if (ASSERT && cut !== str.length) {
    if (re.global === false) re.lastIndex = 0;
    const ref = str.replace(re, repl);
    if (ref !== out) throw new Error(`replaceUpToLast: output differs from replace() for /${re.source}/${re.flags} (closer /${closeRe.source}/)`);
  }
  return out;
}

module.exports = { endOfLast, headUpToLast, replaceUpToLast };
