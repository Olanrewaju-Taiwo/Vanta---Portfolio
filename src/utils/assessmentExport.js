export function latestAssessmentRows(records, normalizeAssessor = (name) => String(name || "").trim().toLowerCase()) {
  const latest = new Map();
  for (const record of records) {
    const idea = String(record.ideaName || "").trim();
    const assessor = normalizeAssessor(record.assessorName);
    if (!idea || !assessor) continue;
    const key = `${idea.toLowerCase()}\u0000${assessor}`;
    const previous = latest.get(key);
    if (!previous || (record._creationTime || 0) > (previous._creationTime || 0)) latest.set(key, record);
  }
  return [...latest.values()];
}

export function averageScoresByIdea(records, normalizeAssessor) {
  const latestRows = latestAssessmentRows(records, normalizeAssessor);
  const totals = new Map();
  for (const row of latestRows) {
    const name = String(row.ideaName || "").trim();
    const group = totals.get(name) || { sum: 0, count: 0 };
    group.sum += Number(row.humanTotal) || 0;
    group.count += 1;
    totals.set(name, group);
  }
  return new Map([...totals].map(([name, group]) => [
    name,
    { score: Math.round(group.sum / group.count * 10) / 10, count: group.count },
  ]));
}
