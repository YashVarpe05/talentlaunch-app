export const CAREER_TARGET_ROLES = [
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "AI Engineer",
  "Machine Learning Engineer",
  "Data Scientist",
  "DevOps Engineer",
  "Cloud Engineer",
  "Android Developer",
  "Cybersecurity Engineer",
  "Product Manager",
  "UI/UX Designer",
  "Research Engineer",
] as const;

export type CareerRoleSkill = {
  name: string;
  priority: "core" | "supporting" | "emerging";
};

export type CareerRoleProfile = {
  label: string;
  skills: CareerRoleSkill[];
  responsibilities: string[];
  certifications: Array<{ title: string; href: string }>;
};

function role(
  label: string,
  core: string[],
  supporting: string[],
  emerging: string[],
  responsibilities: string[],
  certifications: CareerRoleProfile["certifications"] = [],
): CareerRoleProfile {
  return {
    label,
    skills: [
      ...core.map((name) => ({ name, priority: "core" as const })),
      ...supporting.map((name) => ({ name, priority: "supporting" as const })),
      ...emerging.map((name) => ({ name, priority: "emerging" as const })),
    ],
    responsibilities,
    certifications,
  };
}

const PROFILES = [
  role("Frontend Developer", ["JavaScript", "React", "HTML", "CSS"], ["TypeScript", "REST APIs", "Web Accessibility", "Unit Testing", "Git"], ["Next.js"], [
    "Build accessible, responsive product interfaces from approved designs.",
    "Integrate frontend features with APIs and handle loading, error, and empty states.",
    "Improve browser performance, test critical interactions, and review frontend code.",
  ]),
  role("Backend Developer", ["REST APIs", "SQL", "Database Design", "Git"], ["Node.js", "Docker", "Unit Testing", "System Design", "Security"], ["Microservices"], [
    "Design reliable APIs and data models for production workflows.",
    "Implement validation, authorization, observability, and automated tests.",
    "Diagnose performance issues and improve service reliability with the team.",
  ]),
  role("Full Stack Developer", ["JavaScript", "React", "REST APIs", "SQL"], ["TypeScript", "Node.js", "Database Design", "Git", "Unit Testing", "Docker"], ["Next.js"], [
    "Deliver user-facing workflows across frontend, API, and database layers.",
    "Translate product requirements into maintainable, tested releases.",
    "Investigate production issues and improve performance across the stack.",
  ]),
  role("AI Engineer", ["Python", "Machine Learning", "LLM", "Data Analysis"], ["RAG", "FastAPI", "Docker", "MLOps", "PyTorch"], ["Hugging Face"], [
    "Build evaluated AI workflows grounded in product and user requirements.",
    "Design retrieval, prompt, and model integration pipelines with measurable quality.",
    "Monitor latency, cost, safety, and failure behavior in production.",
  ]),
  role("Machine Learning Engineer", ["Python", "Machine Learning", "Statistics", "Data Structures"], ["PyTorch", "TensorFlow", "Feature Engineering", "MLOps", "Docker"], ["Deep Learning"], [
    "Develop reproducible training and evaluation pipelines for machine learning models.",
    "Turn research or prototypes into monitored production services.",
    "Improve data quality, model performance, and inference efficiency.",
  ]),
  role("Data Scientist", ["Python", "Statistics", "Data Analysis", "SQL"], ["pandas", "NumPy", "Data Visualization", "Machine Learning", "A/B Testing"], ["Data Engineering"], [
    "Analyze product or business data and communicate decision-ready findings.",
    "Design trustworthy metrics, experiments, and reproducible analyses.",
    "Partner with engineering and product teams to deploy useful data products.",
  ]),
  role("DevOps Engineer", ["Linux", "Docker", "CI/CD", "Git"], ["Kubernetes", "Terraform", "AWS", "Monitoring", "Security"], ["Site Reliability"], [
    "Automate build, test, deployment, and infrastructure workflows.",
    "Improve service observability, resilience, and incident response readiness.",
    "Partner with developers to reduce deployment risk and operational toil.",
  ], [{ title: "Cloud and DevOps certification paths", href: "https://aws.amazon.com/certification/" }]),
  role("Cloud Engineer", ["AWS", "Linux", "Networking", "Security"], ["Docker", "Terraform", "Kubernetes", "Serverless", "Monitoring"], ["Site Reliability"], [
    "Design secure, reliable cloud environments for application workloads.",
    "Automate infrastructure provisioning, policy, and operational monitoring.",
    "Optimize reliability, performance, and cost with engineering teams.",
  ], [{ title: "Cloud certification paths", href: "https://cloud.google.com/learn/certification" }]),
  role("Android Developer", ["Kotlin", "Android", "Git"], ["Jetpack Compose", "REST APIs", "Unit Testing", "Database Design"], ["Firebase"], [
    "Build reliable Android features with maintainable application architecture.",
    "Integrate APIs, local data, analytics, and resilient offline states.",
    "Test, profile, and improve application quality across supported devices.",
  ]),
  role("Cybersecurity Engineer", ["Security", "Linux", "Computer Networks"], ["Python", "Cryptography", "Cloud", "Testing", "Git"], ["DevOps"], [
    "Assess systems for security weaknesses and document actionable remediation.",
    "Improve identity, network, application, and cloud security controls.",
    "Support monitoring, incident investigation, and secure engineering practices.",
  ], [{ title: "Security certification paths", href: "https://www.comptia.org/certifications/security" }]),
  role("Product Manager", ["Communication", "Data Analysis", "Agile"], ["A/B Testing", "Jira", "Leadership", "User Research"], ["AI"], [
    "Turn customer and business problems into prioritized product outcomes.",
    "Align design, engineering, and stakeholders around measurable delivery plans.",
    "Use qualitative and quantitative evidence to evaluate product decisions.",
  ]),
  role("UI/UX Designer", ["Figma", "UI/UX", "Communication"], ["Web Accessibility", "User Research", "Responsive Design", "HTML", "CSS"], ["Data Visualization"], [
    "Design clear, accessible workflows from research through production handoff.",
    "Create and test interface concepts across responsive breakpoints.",
    "Maintain reusable design patterns and collaborate closely with engineers.",
  ]),
  role("Research Engineer", ["Python", "Research", "Statistics"], ["Machine Learning", "Data Analysis", "Technical Writing", "Git"], ["Deep Learning"], [
    "Translate research questions into reproducible experiments and prototypes.",
    "Evaluate methods rigorously and communicate assumptions, results, and limits.",
    "Collaborate with product and engineering teams to apply validated findings.",
  ]),
] satisfies CareerRoleProfile[];

export const CAREER_ROLE_PROFILES: Readonly<Record<string, CareerRoleProfile>> = Object.fromEntries(
  PROFILES.map((profile) => [profile.label.toLowerCase(), profile]),
);

export function getCareerRoleProfile(value: unknown): CareerRoleProfile | null {
  const normalized = normalizeCareerTargetRole(value);
  return normalized ? CAREER_ROLE_PROFILES[normalized.toLowerCase()] ?? null : null;
}

export function listCareerRoleProfiles(): CareerRoleProfile[] {
  return [...PROFILES];
}

export function normalizeCareerTargetRole(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (normalized.length < 2 || normalized.length > 80) return null;
  const known = CAREER_TARGET_ROLES.find((item) => item.toLowerCase() === normalized.toLowerCase());
  return known ?? normalized;
}
