import { assessorNameKey } from "./assessorNames";

type AssessableIdea = {
  name?: string;
  assessmentSelected?: boolean;
  assessmentStatus?: string;
  assessmentComplete?: boolean;
  portfolioTab?: string;
};

type AssessmentRecord = {
  ideaName?: string;
  assessorName?: string;
  assessorEmail?: string;
};

const normaliseEmail = (email: string | undefined) => (email || "").trim().toLowerCase();
const ideaKey = (name: string | undefined) => (name || "").trim().toLowerCase();

function isAvailableForAssessment(idea: AssessableIdea) {
  return Boolean(
    idea.name?.trim() &&
    idea.assessmentSelected === true &&
    idea.assessmentStatus !== "assessed" &&
    idea.assessmentComplete !== true &&
    idea.portfolioTab !== "hidden",
  );
}

export function getAssessableIdeas(
  portfolio: AssessableIdea[],
  standaloneQueue: AssessableIdea[],
) {
  const ideas = new Map<string, AssessableIdea>();
  for (const idea of [...portfolio, ...standaloneQueue]) {
    if (!isAvailableForAssessment(idea)) continue;
    const key = ideaKey(idea.name);
    if (!ideas.has(key)) ideas.set(key, idea);
  }
  return [...ideas.values()];
}

export function getAssessedIdeaKeysForAssessor(
  assessor: { email?: string; name?: string },
  records: AssessmentRecord[],
) {
  const email = normaliseEmail(assessor.email);
  const name = assessorNameKey(assessor.name);
  return new Set(records
    .filter((record) => {
      const recordEmail = normaliseEmail(record.assessorEmail);
      if (email && recordEmail) return recordEmail === email;
      return name !== "" && assessorNameKey(record.assessorName) === name;
    })
    .map((record) => ideaKey(record.ideaName))
    .filter(Boolean));
}

export function countOutstandingForAssessor(
  ideas: AssessableIdea[],
  assessor: { email?: string; name?: string },
  records: AssessmentRecord[],
) {
  const assessed = getAssessedIdeaKeysForAssessor(assessor, records);
  return ideas.filter((idea) => !assessed.has(ideaKey(idea.name))).length;
}
