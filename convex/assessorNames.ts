/** Canonical display names for historical assessor records with known aliases. */
export function canonicalAssessorName(raw: string | undefined) {
  const name = (raw ?? "").trim().replace(/\s+/g, " ");
  const key = name.toLowerCase();
  if (key === "elizabeth") return "Elizabeth Olagunju";
  if (key === "seyi ahmed" || key === "oluwaseyi ahmed") return "Oluwaseyi Ahmed";
  return name;
}

export function assessorNameKey(raw: string | undefined) {
  return canonicalAssessorName(raw).toLowerCase();
}
