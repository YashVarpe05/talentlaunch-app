import { uniqueLearningSkills, type LearningResource, type LearningResourceLevel } from "./types";

/**
 * Official documentation per role-baseline skill. Career Intelligence links a
 * learning recommendation here, so keys must keep matching gap skill names.
 */
export const OFFICIAL_DOCS: Readonly<Record<string, string>> = {
  JavaScript: "https://developer.mozilla.org/docs/Web/JavaScript",
  TypeScript: "https://www.typescriptlang.org/docs/",
  React: "https://react.dev/learn",
  "Next.js": "https://nextjs.org/docs",
  Python: "https://docs.python.org/3/tutorial/",
  Docker: "https://docs.docker.com/get-started/",
  Kubernetes: "https://kubernetes.io/docs/tutorials/",
  "REST APIs": "https://developer.mozilla.org/docs/Glossary/REST",
  SQL: "https://www.postgresql.org/docs/current/tutorial.html",
  AWS: "https://docs.aws.amazon.com/",
  Git: "https://git-scm.com/docs/gittutorial",
  "Machine Learning": "https://scikit-learn.org/stable/getting_started.html",
  Security: "https://owasp.org/www-project-top-ten/",
};

/** The date every seed URL below was last opened and checked by hand. */
export const SEED_VERIFIED_AT = "2026-11-08T00:00:00.000Z";

const NPTEL_CERTIFICATE = "Free to learn; the certificate needs the proctored NPTEL exam, which has a fee.";

type SeedCourse = {
  provider: string;
  id: string;
  title: string;
  url: string;
  skills: string[];
  level: LearningResourceLevel;
  kind?: LearningResource["kind"];
  isFree?: boolean;
  hasCertificate?: boolean;
  institution?: string;
  certificateNote?: string;
};

function nptel(id: string, title: string, institution: string, skills: string[], level: LearningResourceLevel): SeedCourse {
  return { provider: "nptel", id, title, url: `https://nptel.ac.in/courses/${id}`, skills, level, institution, certificateNote: NPTEL_CERTIFICATE };
}

function freeCodeCamp(path: string, title: string, skills: string[], level: LearningResourceLevel): SeedCourse {
  return { provider: "freecodecamp", id: path, title, url: `https://www.freecodecamp.org/learn/${path}/`, skills, level, certificateNote: "Free certification after the required projects." };
}

function cs50(path: string, title: string, skills: string[], level: LearningResourceLevel): SeedCourse {
  return { provider: "cs50", id: path, title, url: `https://cs50.harvard.edu/${path}/`, skills, level, institution: "Harvard University", certificateNote: "Free CS50 certificate; the edX verified certificate is paid." };
}

const COURSES: SeedCourse[] = [
  nptel("106106145", "Programming, Data Structures and Algorithms Using Python", "IIT Madras", ["Python", "Data Structures", "Algorithms"], "beginner"),
  nptel("106106182", "The Joy of Computing using Python", "IIT Madras", ["Python"], "beginner"),
  nptel("106106212", "Python for Data Science", "IIT Madras", ["Python", "Data Analysis", "Data Science"], "beginner"),
  nptel("106106139", "Introduction to Machine Learning", "IIT Madras", ["Machine Learning"], "intermediate"),
  nptel("106106179", "Data Science for Engineers", "IIT Madras", ["Data Science", "Data Analysis", "Statistics"], "intermediate"),
  nptel("106106184", "Deep Learning", "IIT Ropar", ["Deep Learning", "Machine Learning"], "advanced"),
  nptel("106105175", "Data Base Management System", "IIT Kharagpur", ["DBMS", "SQL", "Database Design"], "beginner"),
  nptel("106105167", "Cloud Computing", "IIT Kharagpur", ["Cloud"], "intermediate"),
  nptel("106105191", "Programming In Java", "IIT Kharagpur", ["Java"], "beginner"),
  nptel("106105183", "Computer Networks and Internet Protocol", "IIT Kharagpur", ["Computer Networks", "Networking"], "intermediate"),
  nptel("106105217", "Ethical Hacking", "IIT Kharagpur", ["Security"], "intermediate"),
  freeCodeCamp("2022/responsive-web-design", "Responsive Web Design Certification", ["HTML", "CSS", "Responsive Design"], "beginner"),
  freeCodeCamp("javascript-algorithms-and-data-structures-v8", "JavaScript Algorithms and Data Structures Certification", ["JavaScript", "Algorithms", "Data Structures"], "beginner"),
  freeCodeCamp("front-end-development-libraries", "Front End Development Libraries Certification", ["React", "JavaScript"], "intermediate"),
  freeCodeCamp("back-end-development-and-apis", "Back End Development and APIs Certification", ["Node.js", "Express", "REST APIs", "MongoDB"], "intermediate"),
  freeCodeCamp("relational-database", "Relational Database Certification", ["SQL", "PostgreSQL", "Git"], "beginner"),
  freeCodeCamp("full-stack-developer-v9", "Certified Full Stack Developer Curriculum", ["JavaScript", "React", "Node.js"], "beginner"),
  freeCodeCamp("scientific-computing-with-python", "Scientific Computing with Python Certification", ["Python"], "beginner"),
  freeCodeCamp("data-analysis-with-python", "Data Analysis with Python Certification", ["Data Analysis", "Python", "pandas", "NumPy"], "intermediate"),
  freeCodeCamp("machine-learning-with-python", "Machine Learning with Python Certification", ["Machine Learning", "Python", "TensorFlow"], "intermediate"),
  freeCodeCamp("information-security", "Information Security Certification", ["Security"], "intermediate"),
  cs50("x", "CS50x: Introduction to Computer Science", ["Algorithms", "Data Structures"], "beginner"),
  cs50("python", "CS50P: Introduction to Programming with Python", ["Python"], "beginner"),
  cs50("web", "CS50W: Web Programming with Python and JavaScript", ["Django", "JavaScript", "SQL"], "intermediate"),
  cs50("ai", "CS50AI: Introduction to Artificial Intelligence with Python", ["AI", "Machine Learning", "Python"], "intermediate"),
  cs50("sql", "CS50 SQL: Introduction to Databases with SQL", ["SQL", "Database Design"], "beginner"),
  { provider: "cisco-netacad", id: "introduction-to-cybersecurity", title: "Introduction to Cybersecurity", url: "https://www.netacad.com/courses/introduction-to-cybersecurity", skills: ["Security"], level: "beginner", institution: "Cisco Networking Academy", certificateNote: "Free certificate of completion and badge." },
  { provider: "cisco-netacad", id: "networking-basics", title: "Networking Basics", url: "https://www.netacad.com/courses/networking-basics", skills: ["Computer Networks", "Networking"], level: "beginner", institution: "Cisco Networking Academy", certificateNote: "Free certificate of completion and badge." },
  { provider: "linux-foundation", id: "lfs101", title: "Introduction to Linux (LFS101)", url: "https://training.linuxfoundation.org/training/introduction-to-linux/", skills: ["Linux"], level: "beginner", hasCertificate: false },
  { provider: "android-developers", id: "android-basics-compose", title: "Android Basics with Compose", url: "https://developer.android.com/courses/android-basics-compose/course", skills: ["Android", "Kotlin", "Jetpack Compose"], level: "beginner", hasCertificate: false },
  // Industry certifications: the exam is paid, so they rank after free options.
  { provider: "aws", id: "certified-cloud-practitioner", title: "AWS Certified Cloud Practitioner", url: "https://aws.amazon.com/certification/certified-cloud-practitioner/", skills: ["AWS", "Cloud"], level: "beginner", kind: "certification", isFree: false },
  { provider: "google-cloud", id: "cloud-digital-leader", title: "Google Cloud Digital Leader", url: "https://cloud.google.com/learn/certification/cloud-digital-leader", skills: ["GCP", "Cloud"], level: "beginner", kind: "certification", isFree: false },
  // Same key the Microsoft Learn sync writes, so a sync refreshes this row.
  { provider: "microsoft-learn", id: "certification.azure-fundamentals", title: "Microsoft Certified: Azure Fundamentals", url: "https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/", skills: ["Azure", "Cloud"], level: "beginner", kind: "certification", isFree: false },
];

const EXTRA_DOCS: Array<{ skill: string; title: string; url: string }> = [
  { skill: "Kotlin", title: "Get started with Kotlin", url: "https://kotlinlang.org/docs/getting-started.html" },
  { skill: "Web Accessibility", title: "Introduction to Web Accessibility (W3C WAI)", url: "https://www.w3.org/WAI/fundamentals/accessibility-intro/" },
  { skill: "UI/UX", title: "Figma Design Basics", url: "https://www.figma.com/resource-library/design-basics/" },
  { skill: "HTML", title: "MDN: Learn web development", url: "https://developer.mozilla.org/en-US/docs/Learn_web_development" },
];

function docsResource(skill: string, title: string, url: string): LearningResource {
  return {
    provider: "official-docs",
    externalId: skill.toLowerCase(),
    title,
    url,
    kind: "docs",
    skills: uniqueLearningSkills([skill]),
    level: null,
    isFree: true,
    hasCertificate: false,
    durationMinutes: null,
    publishedAt: null,
    lastVerifiedAt: SEED_VERIFIED_AT,
    metadata: {},
  };
}

/** Curated, hand-verified catalog. The sync upserts it; reads fall back to it. */

/**
 * Evergreen beginner courses on freeCodeCamp's YouTube channel. The daily YouTube sync only adds
 * recent videos when YOUTUBE_API_KEY is set; these keep the video pick from being empty without it.
 * Every id was opened through YouTube's oEmbed endpoint on SEED_VERIFIED_AT and the title below is
 * the one it returned. `evergreen` lets them pass the recency rule that applies to synced videos.
 */
type SeedVideo = { id: string; title: string; skills: string[]; level: LearningResourceLevel };

const VIDEOS: SeedVideo[] = [
  { id: "rfscVS0vtbw", title: "Learn Python - Full Course for Beginners [Tutorial]", skills: ["Python"], level: "beginner" },
  { id: "PkZNo7MFNFg", title: "Learn JavaScript - Full Course for Beginners", skills: ["JavaScript"], level: "beginner" },
  { id: "gp5H0Vw39yw", title: "Learn TypeScript - Full Course for Beginners", skills: ["TypeScript"], level: "beginner" },
  { id: "bMknfKXIFA8", title: "React Course - Beginner's Tutorial for React JavaScript Library [2022]", skills: ["React"], level: "beginner" },
  { id: "Oe421EPjeBE", title: "Node.js and Express.js - Full Course", skills: ["Node.js", "Express"], level: "beginner" },
  { id: "HXV3zeQKqGY", title: "SQL Tutorial - Full Database Course for Beginners", skills: ["SQL"], level: "beginner" },
  { id: "RGOj5yH7evk", title: "Git and GitHub for Beginners - Crash Course", skills: ["Git", "GitHub"], level: "beginner" },
];

export const SEED_LEARNING_RESOURCES: readonly LearningResource[] = [
  ...Object.entries(OFFICIAL_DOCS).map(([skill, url]) => docsResource(skill, `${skill} official documentation`, url)),
  ...EXTRA_DOCS.map((doc) => docsResource(doc.skill, doc.title, doc.url)),
  ...VIDEOS.map((video): LearningResource => ({
    provider: "youtube",
    externalId: video.id,
    title: video.title,
    url: `https://www.youtube.com/watch?v=${video.id}`,
    kind: "video",
    skills: uniqueLearningSkills(video.skills),
    level: video.level,
    isFree: true,
    hasCertificate: false,
    durationMinutes: null,
    publishedAt: null,
    lastVerifiedAt: SEED_VERIFIED_AT,
    metadata: { channel: "freeCodeCamp.org", evergreen: true },
  })),
  ...COURSES.map((course): LearningResource => ({
    provider: course.provider,
    externalId: course.id,
    title: course.title,
    url: course.url,
    kind: course.kind ?? "course",
    skills: uniqueLearningSkills(course.skills),
    level: course.level,
    isFree: course.isFree ?? true,
    hasCertificate: course.hasCertificate ?? true,
    durationMinutes: null,
    publishedAt: null,
    lastVerifiedAt: SEED_VERIFIED_AT,
    metadata: {
      ...(course.institution ? { institution: course.institution } : {}),
      ...(course.certificateNote ? { certificateNote: course.certificateNote } : {}),
    },
  })),
];
