// Train a nearest-neighbour intent classifier from the bundled bilingual examples.
// IDF weights downweight common words. Character trigrams tolerate misspellings.
window.trainCoach = function trainCoach(course) {
  const words = text => text.toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+/g) || [];
  function features(tokens) {
    const bag = new Map();
    function add(token, value) { bag.set(token, (bag.get(token) || 0) + value); }
    for (const word of tokens) {
      add(word, 1.5);
      const padded = "^" + word + "$";
      for (let i = 0; i < padded.length - 2; i++) add("#" + padded.slice(i, i + 3), 1);
    }
    return bag;
  }

  const samples = [];
  const frequencies = new Map();
  course.forEach(lesson => lesson.lines.forEach((line, index) => {
    for (const phrase of [line[0], ...line.slice(3)]) {
      const tokens = words(phrase);
      const bag = features(tokens);
      bag.forEach((_, key) => frequencies.set(key, 1 + (frequencies.get(key) || 0)));
      samples.push({ key: lesson.id + "-" + index, phrase, tokens, bag });
    }
  }));

  function vector(bag) {
    let norm = 0;
    const result = new Map();
    bag.forEach((count, feature) => {
      const weight = count * (1 + Math.log((1 + samples.length) / (1 + (frequencies.get(feature) || 0))));
      result.set(feature, weight);
      norm += weight * weight;
    });
    result.forEach((weight, feature) => result.set(feature, weight / Math.sqrt(norm)));
    return result;
  }
  samples.forEach(sample => { sample.vector = vector(sample.bag); });

  function predict(text, target) {
    const input = words(text);
    const inputVector = vector(features(input));
    let best = null;
    let score = 0;
    for (const sample of samples) {
      if (target && sample.key !== target) continue;
      let similarity = 0;
      sample.vector.forEach((weight, feature) => { similarity += weight * (inputVector.get(feature) || 0); });
      if (sample.tokens.join(" ") === input.join(" ")) similarity = 2;
      if (similarity > score) {
        score = similarity;
        best = sample;
      }
    }
    if (!best || score < 0.32) return null;
    const missing = best.tokens.filter(token => !input.includes(token));
    return { key: best.key, phrase: best.phrase, exact: score === 2, missing, score };
  }
  return predict;
};
