const DISPLAY_FIELDS = [
  ["Idea node", ["ideaNode"]],
  ["Submitter", ["submitterName", "submitter"]],
  ["Submitter email", ["submitterEmail"]],
  ["Submitter phone", ["submitterPhone"]],
  ["Team email", ["submitterTeam"]],
  ["Sector / Theme", ["sector"]],
  ["Problem / Description", ["description", "problem"]],
  ["Proposed Solution", ["solution"]],
  ["Target Customers", ["targetCustomer", "target"]],
  ["Go-to-Market", ["goToMarket", "gtm"]],
  ["Monetization", ["monetization", "expectedRevenue"]],
  ["Competitors / Similar Solutions", ["similarSolutions", "similar"]],
  ["Value Proposition", ["valueProposition"]],
  ["Additional Context", ["additionalContext", "additional"]],
  ["Submission date", ["submittedAt"]],
  ["Source", ["submissionType", "source"]],
];

function hasValue(value) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function legacyContextEntries(context) {
  if (!hasValue(context)) return [];
  return String(context).split(/\r?\n/).flatMap((line) => {
    const separator = line.indexOf(":");
    if (separator <= 0) return [];
    const question = line.slice(0, separator).trim();
    const answer = line.slice(separator + 1).trim();
    return question && answer ? [[question, answer]] : [];
  });
}

export function submissionAnswerEntries(data, idea = {}) {
  if (Array.isArray(data) && data.length) {
    return data
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => [
        String(entry.question ?? entry.column ?? ""),
        entry.answer ?? entry.value ?? "",
      ]);
  }
  if (data && typeof data === "object" && !Array.isArray(data)) {
    return Object.entries(data);
  }

  const entries = legacyContextEntries(idea.additionalContext || idea.additional);
  const knownLabels = new Set(entries.map(([question]) => question.toLowerCase()));
  for (const [label, keys] of DISPLAY_FIELDS) {
    const value = keys.map((key) => idea[key]).find(hasValue);
    if (hasValue(value) && !knownLabels.has(label.toLowerCase())) {
      entries.push([label, value]);
      knownLabels.add(label.toLowerCase());
    }
  }
  if (Array.isArray(idea.attachmentUrls) && idea.attachmentUrls.length && !knownLabels.has("attachments")) {
    entries.push(["Attachments", idea.attachmentUrls.join("\n")]);
  }
  if (hasValue(idea.externalUrl) && !knownLabels.has("monday item")) {
    entries.push(["Monday item", idea.externalUrl]);
  }
  return entries;
}
