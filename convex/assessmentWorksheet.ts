export function normalizeWorksheetIdeaName(name: string) {
  return name
    .replace(/â[\u0080-\u00bf][\u0080-\u00bf]/gi, " ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function gradeForWorksheetScore(score: number) {
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    throw new Error("Assessment scores must be between 0 and 100");
  }
  if (score >= 86) return "A*";
  if (score >= 76) return "A";
  if (score >= 66) return "B";
  if (score >= 57) return "C";
  return "D";
}

export function outcomeForWorksheetScore(score: number) {
  const grade = gradeForWorksheetScore(score);
  const result = grade === "A*" || grade === "A"
    ? "passed"
    : grade === "B" || grade === "C"
      ? "reserved"
      : "declined";
  const phase = result === "passed" ? "Passed" : result === "reserved" ? "Reserved" : "Declined";
  return { grade, result, phase };
}
