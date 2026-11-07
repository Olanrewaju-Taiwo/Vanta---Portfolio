/** Canonical display names for historical assessor records with known aliases. */
export function normalizeAssessorName(raw: string | undefined) {
  return (raw ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function canonicalAssessorName(raw: string | undefined) {
  const name = (raw ?? "").trim().replace(/\s+/g, " ");
  const key = normalizeAssessorName(name);
  if (key === "elizabeth" || key === "elizabeth olagunju") return "Elizabeth Olagunju";
  if (key === "seyi ahmed" || key === "oluwaseyi ahmed") return "Oluwaseyi Ahmed";
  return name;
}

export function assessorNameKey(raw: string | undefined) {
  return normalizeAssessorName(canonicalAssessorName(raw));
}
