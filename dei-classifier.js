(() => {
  const raw = window.DEI_BROWSER_MODEL;
  if (!raw) throw new Error("DEI browser model did not load");

  function decodeFloat32(encoded) {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new Float32Array(bytes.buffer);
  }

  const idf = decodeFloat32(raw.idfFloat32Base64);
  const coefficients = decodeFloat32(raw.coefficientFloat32Base64);
  const stopWords = new Set(raw.stopWords);
  let featureIndex;

  function indexFeatures() {
    if (!featureIndex) {
      featureIndex = new Map(raw.features.map((feature, index) => [feature, index]));
    }
    return featureIndex;
  }

  function normalizeText(text) {
    return String(text)
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[–—]/g, "-")
      .replace(/[-/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  const orderedTerms = [...new Set(raw.maskTerms)].sort((left, right) => (
    right.split(" ").length - left.split(" ").length
    || right.length - left.length
    || left.localeCompare(right)
  ));
  const termAlternatives = orderedTerms.map((term) => (
    escapeRegex(term).replace(/ /g, "\\s+")
  ));
  const termPatternSource = `(^|[^\\p{L}\\p{N}\\p{M}_])(${termAlternatives.join("|")})(?=$|[^\\p{L}\\p{N}\\p{M}_])`;

  function matchAndMask(text) {
    const normalized = normalizeText(text);
    const matchPattern = new RegExp(termPatternSource, "giu");
    const matches = [];
    let match;
    while ((match = matchPattern.exec(normalized)) !== null) {
      matches.push(match[2].replace(/\s+/g, " "));
    }
    const maskPattern = new RegExp(termPatternSource, "giu");
    const masked = normalized
      .replace(maskPattern, (full, prefix) => `${prefix} `)
      .replace(/\s+/g, " ")
      .trim();
    return { normalized, masked, matches: [...new Set(matches)].sort() };
  }

  function scoreMaskedText(maskedText) {
    const tokens = (maskedText.match(/[\p{L}\p{N}\p{M}_]{2,}/gu) || [])
      .filter((token) => !stopWords.has(token));
    const counts = new Map();
    for (let index = 0; index < tokens.length; index += 1) {
      const candidates = [tokens[index]];
      if (index + 1 < tokens.length) candidates.push(`${tokens[index]} ${tokens[index + 1]}`);
      candidates.forEach((feature) => {
        const featureId = indexFeatures().get(feature);
        if (featureId !== undefined) counts.set(featureId, (counts.get(featureId) || 0) + 1);
      });
    }

    let squaredNorm = 0;
    const weighted = [];
    counts.forEach((count, featureId) => {
      const value = (1 + Math.log(count)) * idf[featureId];
      squaredNorm += value * value;
      weighted.push([featureId, value]);
    });
    const norm = Math.sqrt(squaredNorm);
    let decision = raw.intercept;
    const featureStats = new Map();
    if (norm > 0) {
      weighted.forEach(([featureId, value]) => {
        const contribution = value / norm * coefficients[featureId];
        decision += contribution;
        featureStats.set(raw.features[featureId], {
          feature: raw.features[featureId],
          count: counts.get(featureId),
          contribution,
        });
      });
    }
    return {
      decision,
      probability: 1 / (1 + Math.exp(-decision)),
      featureStats,
    };
  }

  function sentenceRanges(text) {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
      return [...segmenter.segment(text)].map((segment) => ({
        start: segment.index,
        end: segment.index + segment.segment.length,
      }));
    }
    const ranges = [];
    const pattern = /[^.!?]+(?:[.!?]+|$)/g;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      ranges.push({ start: match.index, end: match.index + match[0].length });
    }
    return ranges.length ? ranges : [{ start: 0, end: text.length }];
  }

  function explicitRanges(text) {
    const pattern = new RegExp(termPatternSource, "giu");
    const ranges = [];
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const start = match.index + match[1].length;
      ranges.push({ start, end: start + match[2].length });
    }
    return ranges;
  }

  function buildEvidence(text, featureStats) {
    const displayText = String(text).replace(/\s+/g, " ").trim();
    const highlightedFeatures = new Set(
      [...featureStats.values()]
        .filter((feature) => feature.contribution > 0)
        .sort((left, right) => right.contribution - left.contribution)
        .slice(0, 20)
        .map((feature) => feature.feature),
    );
    const excluded = explicitRanges(displayText);
    const sentences = sentenceRanges(displayText).map((range, index) => ({
      ...range,
      index,
      positiveContribution: 0,
      strongest: false,
    }));
    const tokens = [];
    const tokenPattern = /[\p{L}\p{N}\p{M}_]{2,}/gu;
    let match;
    while ((match = tokenPattern.exec(displayText)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (excluded.some((range) => start < range.end && end > range.start)) continue;
      const value = normalizeText(match[0]);
      if (stopWords.has(value)) continue;
      const sentence = sentences.find((range) => start >= range.start && start < range.end);
      tokens.push({
        value,
        start,
        end,
        sentenceIndex: sentence?.index ?? Math.max(0, sentences.length - 1),
        positiveContribution: 0,
        highlightContribution: 0,
        features: new Map(),
      });
    }

    function allocate(feature, occurrenceTokens) {
      const stats = featureStats.get(feature);
      if (!stats || stats.contribution <= 0) return;
      const occurrenceContribution = stats.contribution / stats.count;
      const tokenContribution = occurrenceContribution / occurrenceTokens.length;
      occurrenceTokens.forEach((token) => {
        token.positiveContribution += tokenContribution;
        if (highlightedFeatures.has(feature)) {
          token.highlightContribution += tokenContribution;
          token.features.set(feature, (token.features.get(feature) || 0) + tokenContribution);
        }
        if (sentences[token.sentenceIndex]) {
          sentences[token.sentenceIndex].positiveContribution += tokenContribution;
        }
      });
    }

    for (let index = 0; index < tokens.length; index += 1) {
      allocate(tokens[index].value, [tokens[index]]);
      if (index + 1 < tokens.length) {
        allocate(`${tokens[index].value} ${tokens[index + 1].value}`, [tokens[index], tokens[index + 1]]);
      }
    }

    const strongestSentences = sentences
      .filter((sentence) => sentence.positiveContribution > 0)
      .sort((left, right) => right.positiveContribution - left.positiveContribution)
      .slice(0, 3);
    strongestSentences.forEach((sentence) => { sentence.strongest = true; });
    const maxTokenContribution = Math.max(0, ...tokens.map((token) => token.highlightContribution));
    return {
      text: displayText,
      explicitRanges: excluded,
      sentences,
      tokens: tokens
        .filter((token) => token.highlightContribution > 0)
        .map((token) => ({
          start: token.start,
          end: token.end,
          sentenceIndex: token.sentenceIndex,
          contribution: token.highlightContribution,
          strength: maxTokenContribution ? token.highlightContribution / maxTokenContribution : 0,
          features: [...token.features.entries()]
            .map(([feature, contribution]) => ({ feature, contribution }))
            .sort((left, right) => right.contribution - left.contribution),
        })),
    };
  }

  function analyze(text) {
    const prepared = matchAndMask(text);
    const score = scoreMaskedText(prepared.masked);
    return {
      ...prepared,
      probability: score.probability,
      decision: score.decision,
      classifierPositive: score.probability >= raw.threshold,
      threshold: raw.threshold,
      featureContributions: [...score.featureStats.values()]
        .sort((left, right) => right.contribution - left.contribution),
      evidence: buildEvidence(text, score.featureStats),
    };
  }

  window.DEI_CLASSIFIER = {
    analyze,
    sample: raw.sample,
    samples: raw.samples || [raw.sample],
    threshold: raw.threshold,
  };
})();
