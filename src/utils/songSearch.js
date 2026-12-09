const CONTRACTION_RULES = [
  [/\bi['’`]ll\b/gi, 'i will'],
  [/\byou['’`]ll\b/gi, 'you will'],
  [/\bwe['’`]ll\b/gi, 'we will'],
  [/\bthey['’`]ll\b/gi, 'they will'],
  [/\bhe['’`]ll\b/gi, 'he will'],
  [/\bshe['’`]ll\b/gi, 'she will'],
  [/\bi['’`]m\b/gi, 'i am'],
  [/\byou['’`]re\b/gi, 'you are'],
  [/\bwe['’`]re\b/gi, 'we are'],
  [/\bthey['’`]re\b/gi, 'they are'],
  [/\bi['’`]ve\b/gi, 'i have'],
  [/\byou['’`]ve\b/gi, 'you have'],
  [/\bwe['’`]ve\b/gi, 'we have'],
  [/\bthey['’`]ve\b/gi, 'they have'],
  [/\bdon['’`]t\b/gi, 'do not'],
  [/\bdoesn['’`]t\b/gi, 'does not'],
  [/\bdidn['’`]t\b/gi, 'did not'],
  [/\bwon['’`]t\b/gi, 'will not'],
  [/\bcan['’`]t\b/gi, 'can not'],
  [/\bcannot\b/gi, 'can not'],
  [/\bisn['’`]t\b/gi, 'is not'],
  [/\baren['’`]t\b/gi, 'are not'],
  [/\bwasn['’`]t\b/gi, 'was not'],
  [/\bweren['’`]t\b/gi, 'were not'],
  [/\bthere['’`]s\b/gi, 'there is'],
  [/\bthat['’`]s\b/gi, 'that is'],
  [/\bit['’`]s\b/gi, 'it is'],
  [/\bwho['’`]s\b/gi, 'who is'],
  [/\bwhat['’`]s\b/gi, 'what is'],
];

function expandContractions(text) {
  if (!text) return '';
  let out = String(text);
  for (const [pattern, replacement] of CONTRACTION_RULES) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * Normalizes song metadata, lyrics, and queries for consistent matching:
 * - Lowercases and strips diacritics
 * - Merges digit-group commas (e.g. "10,000" -> "10000")
 * - Removes apostrophes so "God's" / "Gods" match cleanly
 * - Collapses punctuation and line breaks into single spaces
 */
export function normalizeSearchText(text) {
  if (!text) return '';
  let str = String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

  while (/(\d),(\d)/.test(str)) {
    str = str.replace(/(\d),(\d)/g, '$1$2');
  }

  return str
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Precomputes normalized search fields for an array of song documents.
 */
export function prepareSongIndex(songs = []) {
  return songs.map(item => {
    const rawTitle = item.title || '';
    const rawArtist = item.artist || '';
    const rawCcli = item.ccli ? String(item.ccli) : '';
    const rawLyrics = item.lyrics || '';

    const normTitle = normalizeSearchText(rawTitle);
    const expandedTitle = normalizeSearchText(expandContractions(rawTitle));
    const normArtist = normalizeSearchText(rawArtist);
    const normCcli = normalizeSearchText(rawCcli);
    const normLyrics = normalizeSearchText(rawLyrics);
    const expandedLyrics = normalizeSearchText(expandContractions(rawLyrics));

    const normLines = rawLyrics
      ? rawLyrics.split(/\r?\n/).map(normalizeSearchText).filter(Boolean)
      : [];
    const expandedLines = rawLyrics
      ? rawLyrics.split(/\r?\n/).map(l => normalizeSearchText(expandContractions(l))).filter(Boolean)
      : [];

    const titleWords = normTitle ? normTitle.split(' ') : [];
    const expandedTitleWords = expandedTitle ? expandedTitle.split(' ') : [];
    const artistWords = normArtist ? normArtist.split(' ') : [];
    const expandedLyricWords = expandedLyrics ? expandedLyrics.split(' ') : [];

    return {
      item,
      sortTitle: rawTitle.toLowerCase(),
      normTitle,
      expandedTitle,
      normArtist,
      normCcli,
      normLyrics,
      expandedLyrics,
      normTitleCompact: normTitle.replace(/\s+/g, ''),
      normArtistCompact: normArtist.replace(/\s+/g, ''),
      normLines,
      expandedLines,
      titleWords,
      expandedTitleWords,
      artistWords,
      expandedLyricWords,
      paddedTitle: normTitle ? ` ${normTitle} ` : '',
      paddedExpandedTitle: expandedTitle ? ` ${expandedTitle} ` : '',
      paddedArtist: normArtist ? ` ${normArtist} ` : '',
      paddedLyrics: normLyrics ? ` ${normLyrics} ` : '',
      paddedExpandedLyrics: expandedLyrics ? ` ${expandedLyrics} ` : '',
    };
  });
}

function matchPhrase(text, paddedText, needle, allowMidWord = false) {
  if (!text || !needle) return null;

  if (text === needle) {
    return { kind: 'exact', index: 0 };
  }
  if (paddedText.startsWith(` ${needle} `)) {
    return { kind: 'startsWhole', index: 0 };
  }
  if (text.startsWith(needle)) {
    return { kind: 'startsPrefix', index: 0 };
  }

  const wholeIdx = paddedText.indexOf(` ${needle} `);
  if (wholeIdx !== -1) {
    return { kind: 'wholePhrase', index: wholeIdx };
  }

  const prefixIdx = paddedText.indexOf(` ${needle}`);
  if (prefixIdx !== -1) {
    return { kind: 'prefixPhrase', index: prefixIdx };
  }

  if (allowMidWord && needle.length >= 3) {
    const subIdx = text.indexOf(needle);
    if (subIdx !== -1) {
      return { kind: 'substring', index: subIdx };
    }
  }

  return null;
}

function hasSingleLinePhrase(lines, needle, wholeWordEnd) {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const padded = ` ${line} `;
    if (wholeWordEnd) {
      if (padded.includes(` ${needle} `)) return true;
    } else if (padded.includes(` ${needle}`)) {
      return true;
    }
  }
  return false;
}

function scoreFieldPhrase(baseBand, match, fieldLen, queryLen) {
  let offset = 0;
  switch (match.kind) {
    case 'exact': offset = 90; break;
    case 'startsWhole': offset = 70; break;
    case 'startsPrefix': offset = 60; break;
    case 'wholePhrase': offset = 45; break;
    case 'prefixPhrase': offset = 35; break;
    case 'substring': offset = 15; break;
    default: offset = 0;
  }

  const coverage = fieldLen > 0 ? Math.min(1, queryLen / fieldLen) : 0;
  const positionBonus = match.index >= 0 ? Math.max(0, 1 - match.index / Math.max(fieldLen, 1)) : 0;
  return baseBand + offset + coverage * 6 + positionBonus * 3;
}

function matchMetadataToken(token, words, normText, isLastToken, allowSingleCharPrefix) {
  if (!words.length) return 0;

  let best = 0;
  const allowPrefix = isLastToken || token.length >= 2 || allowSingleCharPrefix;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === token) return 3;
    if (allowPrefix && w.startsWith(token)) {
      if (best < 2) best = 2;
    }
  }

  if (best === 0 && token.length >= 3 && normText.includes(token)) {
    best = 1;
  }

  return best;
}

function matchCcliToken(token, normCcli) {
  if (!normCcli) return 0;
  if (normCcli === token) return 3;
  if (token.length >= 2 && normCcli.startsWith(token)) return 2;
  if (token.length >= 3 && normCcli.includes(token)) return 1;
  return 0;
}

function scoreAllTokensInSingleField(tokens, words, normText, allowSingleCharPrefix) {
  let totalStrength = 0;
  let inOrderCount = 0;
  let lastMatchedIdx = -1;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const isLast = i === tokens.length - 1;
    const strength = matchMetadataToken(token, words, normText, isLast, allowSingleCharPrefix);
    if (strength === 0) return null;
    totalStrength += strength;

    const allowPrefix = isLast || token.length >= 2 || allowSingleCharPrefix;
    const foundIdx = words.findIndex((w, idx) =>
      idx > lastMatchedIdx && (w === token || (allowPrefix && w.startsWith(token)))
    );
    if (foundIdx !== -1) {
      inOrderCount++;
      lastMatchedIdx = foundIdx;
    }
  }

  const avgStrength = totalStrength / tokens.length; // 1..3
  const orderRatio = inOrderCount / tokens.length;   // 0..1
  const coverage = Math.min(1, tokens.length / Math.max(words.length, 1));
  return avgStrength * 8 + orderRatio * 4 + coverage * 4;
}

function scoreCrossFieldMetadata(tokens, doc) {
  let totalStrength = 0;
  let titleHits = 0;
  let artistHits = 0;
  let ccliHits = 0;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const isLast = i === tokens.length - 1;

    const titleStrength = Math.max(
      matchMetadataToken(token, doc.titleWords, doc.normTitle, isLast, false),
      matchMetadataToken(token, doc.expandedTitleWords, doc.expandedTitle, isLast, false)
    );
    const artistStrength = matchMetadataToken(token, doc.artistWords, doc.normArtist, isLast, true);
    const ccliStrength = matchCcliToken(token, doc.normCcli);

    const best = Math.max(titleStrength, artistStrength, ccliStrength);
    if (best === 0) return null;

    totalStrength += best;
    if (titleStrength > 0) titleHits++;
    if (artistStrength > 0) artistHits++;
    if (ccliStrength > 0) ccliHits++;
  }

  const avgStrength = totalStrength / tokens.length; // 1..3
  const distinctFields = (titleHits > 0 ? 1 : 0) + (artistHits > 0 ? 1 : 0) + (ccliHits > 0 ? 1 : 0);
  const metaWordCount = doc.titleWords.length + doc.artistWords.length;
  const coverage = Math.min(1, tokens.length / Math.max(metaWordCount, 1));
  return 500 + avgStrength * 12 + distinctFields * 2 + coverage * 5;
}

function scorePrimaryDoc(doc, normQuery, expandedQuery, tokens, expandedTokens) {
  let bestScore = 0;
  let matchedChannels = 0;

  // 1. Title exact / phrase match (Band 1000)
  const titleMatch = matchPhrase(doc.normTitle, doc.paddedTitle, normQuery, true);
  if (titleMatch) {
    bestScore = Math.max(bestScore, scoreFieldPhrase(1000, titleMatch, doc.normTitle.length, normQuery.length));
    matchedChannels++;
  } else if (expandedQuery && doc.expandedTitle) {
    const expTitleMatch = matchPhrase(doc.expandedTitle, doc.paddedExpandedTitle, expandedQuery, false);
    if (expTitleMatch) {
      bestScore = Math.max(bestScore, scoreFieldPhrase(1000, expTitleMatch, doc.expandedTitle.length, expandedQuery.length) - 4);
      matchedChannels++;
    }
  }

  // 2. CCLI exact / prefix match (Band 900)
  if (doc.normCcli) {
    if (doc.normCcli === normQuery) {
      bestScore = Math.max(bestScore, 990);
      matchedChannels++;
    } else if (normQuery.length >= 2 && doc.normCcli.startsWith(normQuery)) {
      bestScore = Math.max(bestScore, 960);
      matchedChannels++;
    } else if (normQuery.length >= 3 && doc.normCcli.includes(normQuery)) {
      bestScore = Math.max(bestScore, 920);
      matchedChannels++;
    }
  }

  // 3. Artist exact / phrase match (Band 800)
  const artistMatch = matchPhrase(doc.normArtist, doc.paddedArtist, normQuery, true);
  if (artistMatch) {
    bestScore = Math.max(bestScore, scoreFieldPhrase(800, artistMatch, doc.normArtist.length, normQuery.length));
    matchedChannels++;
  }

  // 4. Multi-token all-in-Title or all-in-Artist (Band 700)
  if (tokens.length >= 2) {
    const titleTokenScore =
      scoreAllTokensInSingleField(tokens, doc.titleWords, doc.normTitle, false) ??
      (expandedTokens.length >= 2
        ? scoreAllTokensInSingleField(expandedTokens, doc.expandedTitleWords, doc.expandedTitle, false)
        : null);
    if (titleTokenScore !== null) {
      bestScore = Math.max(bestScore, 750 + titleTokenScore);
      matchedChannels++;
    }

    const artistTokenScore = scoreAllTokensInSingleField(tokens, doc.artistWords, doc.normArtist, true);
    if (artistTokenScore !== null) {
      bestScore = Math.max(bestScore, 710 + artistTokenScore);
      matchedChannels++;
    }
  }

  // 5. Contiguous Lyric Phrase match (Band 600) — complete string only!
  const lyricMatch = matchPhrase(doc.normLyrics, doc.paddedLyrics, normQuery, false);
  if (lyricMatch) {
    const isWhole = lyricMatch.kind === 'exact' || lyricMatch.kind === 'startsWhole' || lyricMatch.kind === 'wholePhrase';
    const sameLine = hasSingleLinePhrase(doc.normLines, normQuery, isWhole);
    const posBonus = doc.normLyrics.length > 0
      ? Math.max(0, 1 - lyricMatch.index / doc.normLyrics.length) * 4
      : 0;
    const score = (isWhole ? 660 : 640) + (sameLine ? 15 : 0) + posBonus;
    bestScore = Math.max(bestScore, score);
    matchedChannels++;
  } else if (expandedQuery && doc.expandedLyrics) {
    const expLyricMatch = matchPhrase(doc.expandedLyrics, doc.paddedExpandedLyrics, expandedQuery, false);
    if (expLyricMatch) {
      const isWhole = expLyricMatch.kind === 'exact' || expLyricMatch.kind === 'startsWhole' || expLyricMatch.kind === 'wholePhrase';
      const sameLine = hasSingleLinePhrase(doc.expandedLines, expandedQuery, isWhole);
      const posBonus = doc.expandedLyrics.length > 0
        ? Math.max(0, 1 - expLyricMatch.index / doc.expandedLyrics.length) * 4
        : 0;
      const score = (isWhole ? 625 : 610) + (sameLine ? 10 : 0) + posBonus;
      bestScore = Math.max(bestScore, score);
      matchedChannels++;
    }
  }

  // 6. Cross-field Metadata match (Band 500) — e.g. "Matt 10000"
  if (tokens.length >= 2 || expandedTokens.length >= 2) {
    const crossScore =
      (tokens.length >= 2 ? scoreCrossFieldMetadata(tokens, doc) : null) ??
      (expandedQuery !== normQuery && expandedTokens.length >= 2
        ? scoreCrossFieldMetadata(expandedTokens, doc)
        : null);
    if (crossScore !== null) {
      bestScore = Math.max(bestScore, crossScore);
      matchedChannels++;
    }
  }

  if (bestScore === 0) return 0;

  // Small tie-break bonus if a song matched in more than one channel (e.g. Title + Lyrics)
  return bestScore + Math.min(2, (matchedChannels - 1) * 0.75);
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance with early exit.
 */
function editDistance(a, b, maxDist) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return Infinity;
  if (a === b) return 0;
  if (m === 0) return n;
  if (n === 0) return m;

  let prevPrev = new Array(n + 1).fill(0);
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);

    for (let j = 1; j <= n; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost // substitution
      );

      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
        val = Math.min(val, prevPrev[j - 2] + 1); // transposition
      }

      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return Infinity;
    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[n] <= maxDist ? prev[n] : Infinity;
}

function maxEditsForToken(len) {
  if (len <= 2) return 0;
  if (len <= 7) return 1;
  return 2;
}

function fuzzyWordCost(token, word, isLastToken) {
  if (word === token) return 0;
  if ((isLastToken || token.length >= 2) && word.startsWith(token)) return 0.25;

  const maxDist = maxEditsForToken(token.length);
  if (maxDist === 0) return Infinity;

  // For 3-letter words, require the first character to match so short words don't over-match
  if (token.length === 3 && token[0] !== word[0]) return Infinity;

  let best = editDistance(token, word, maxDist);

  // Also check prefix typo while typing the last token (e.g. "wrosh" -> "worship")
  if (isLastToken && token.length >= 4 && word.length > token.length) {
    const prefixDist = editDistance(token, word.slice(0, token.length), 1);
    if (prefixDist < best) best = prefixDist + 0.25;
  }

  return best;
}

function scoreFallbackMetadata(tokens, compactQuery, doc) {
  // Spaceless match (e.g. "mattredman" or "10000reasons")
  if (tokens.length === 1 && compactQuery.length >= 5) {
    if (doc.normTitleCompact.includes(compactQuery)) return 360;
    if (doc.normArtistCompact.includes(compactQuery)) return 340;
  }

  const metaWords = [...doc.titleWords, ...doc.expandedTitleWords, ...doc.artistWords];
  if (doc.normCcli) metaWords.push(doc.normCcli);
  if (!metaWords.length) return 0;

  let totalCost = 0;
  let maxAllowedTotal = Math.max(1, tokens.length);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const isLast = i === tokens.length - 1;
    let bestTokenCost = Infinity;

    for (let j = 0; j < metaWords.length; j++) {
      const cost = fuzzyWordCost(token, metaWords[j], isLast);
      if (cost < bestTokenCost) {
        bestTokenCost = cost;
        if (cost === 0) break;
      }
    }

    if (bestTokenCost === Infinity) return 0;
    totalCost += bestTokenCost;
    if (totalCost > maxAllowedTotal) return 0;
  }

  return 350 - totalCost * 15;
}

function scoreFallbackFuzzyLyricPhrase(tokens, queryLen, doc) {
  const words = doc.expandedLyricWords;
  const k = tokens.length;
  if (words.length < k) return 0;

  if (k === 1 && tokens[0].length < 4) return 0;

  const maxTotalCost = Math.max(1, Math.floor(queryLen / 6));
  let bestCost = Infinity;

  for (let start = 0; start <= words.length - k; start++) {
    let windowCost = 0;
    let ok = true;

    for (let j = 0; j < k; j++) {
      const cost = fuzzyWordCost(tokens[j], words[start + j], j === k - 1);
      if (cost === Infinity) {
        ok = false;
        break;
      }
      windowCost += cost;
      if (windowCost > maxTotalCost || windowCost >= bestCost) {
        ok = false;
        break;
      }
    }

    if (ok) {
      bestCost = windowCost;
      if (bestCost <= 0.5) break;
    }
  }

  if (bestCost === Infinity) return 0;
  return 250 - bestCost * 15;
}

/**
 * Tight ordered near-phrase lyric match for queries with 3+ words when a word was omitted
 * (e.g. "I will worship forever" -> "I will worship You forever").
 * Allows at most 1 skipped word between adjacent query tokens and at most 2 skipped words total.
 */
function scoreFallbackNearLyricPhrase(tokens, doc) {
  const k = tokens.length;
  if (k < 3) return 0;
  const words = doc.expandedLyricWords;
  if (words.length < k) return 0;

  const firstToken = tokens[0];
  let bestSkipped = Infinity;

  for (let start = 0; start <= words.length - k; start++) {
    if (words[start] !== firstToken) continue;

    // Greedy/small-branch search with max 1 skipped word per step and max 2 total
    const searchFrom = (tokenIdx, prevPos, skippedSoFar) => {
      if (skippedSoFar > 2 || skippedSoFar >= bestSkipped) return;
      if (tokenIdx === k) {
        bestSkipped = skippedSoFar;
        return;
      }

      const token = tokens[tokenIdx];
      const isLast = tokenIdx === k - 1;
      const maxPos = Math.min(words.length - 1, prevPos + 2);

      for (let pos = prevPos + 1; pos <= maxPos; pos++) {
        const w = words[pos];
        const matched = w === token || (isLast && w.startsWith(token));
        if (matched) {
          searchFrom(tokenIdx + 1, pos, skippedSoFar + (pos - prevPos - 1));
        }
      }
    };

    searchFrom(1, start, 0);
    if (bestSkipped === 1) break;
  }

  if (bestSkipped === Infinity) return 0;
  return 150 - bestSkipped * 20;
}

/**
 * Searches prepared song documents and returns matching original song items,
 * ordered with the closest / strongest match at the top.
 */
export function searchSongs(preparedIndex, rawQuery) {
  if (!preparedIndex || !preparedIndex.length) return [];

  const trimmed = (rawQuery || '').trim();
  if (!trimmed) return [];

  const normQuery = normalizeSearchText(trimmed);
  if (!normQuery) {
    // Punctuation-only query fallback
    const lower = trimmed.toLowerCase();
    return preparedIndex
      .filter(doc =>
        doc.sortTitle.includes(lower) ||
        (doc.item.artist || '').toLowerCase().includes(lower) ||
        (doc.item.lyrics || '').toLowerCase().includes(lower)
      )
      .map(doc => doc.item);
  }

  const expandedQuery = normalizeSearchText(expandContractions(trimmed));
  const tokens = normQuery.split(' ').filter(Boolean);
  const expandedTokens = expandedQuery ? expandedQuery.split(' ').filter(Boolean) : tokens;

  // Stage 1: High-precision primary matching (Title / Artist / CCLI + Contiguous Lyric Phrase)
  const primaryScored = [];
  for (let i = 0; i < preparedIndex.length; i++) {
    const doc = preparedIndex[i];
    const score = scorePrimaryDoc(doc, normQuery, expandedQuery, tokens, expandedTokens);
    if (score > 0) {
      primaryScored.push({ doc, score });
    }
  }

  if (primaryScored.length > 0) {
    primaryScored.sort((a, b) =>
      b.score - a.score || a.doc.sortTitle.localeCompare(b.doc.sortTitle)
    );
    return primaryScored.map(entry => entry.doc.item);
  }

  // Stage 2: Typo & near-phrase fallback ONLY when no exact/primary matches exist
  const compactQuery = normQuery.replace(/\s+/g, '');
  const fallbackScored = [];

  for (let i = 0; i < preparedIndex.length; i++) {
    const doc = preparedIndex[i];
    const metaScore = scoreFallbackMetadata(tokens, compactQuery, doc);
    const fuzzyLyricScore = scoreFallbackFuzzyLyricPhrase(expandedTokens, expandedQuery.length, doc);
    const nearLyricScore = scoreFallbackNearLyricPhrase(expandedTokens, doc);
    const score = Math.max(metaScore, fuzzyLyricScore, nearLyricScore);
    if (score > 0) {
      fallbackScored.push({ doc, score });
    }
  }

  fallbackScored.sort((a, b) =>
    b.score - a.score || a.doc.sortTitle.localeCompare(b.doc.sortTitle)
  );
  return fallbackScored.map(entry => entry.doc.item);
}
