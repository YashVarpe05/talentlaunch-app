import { textHasSkill } from "./skill-match";

export const RESUME_SKILL_TAXONOMY_VERSION = "2026.07.1";

export type ResumeSkillCategory =
  | "language"
  | "frontend"
  | "backend"
  | "mobile"
  | "database"
  | "cloud_devops"
  | "data_ai"
  | "computer_science"
  | "testing_quality"
  | "tools_practices"
  | "other";

type SkillGroup = { category: ResumeSkillCategory; names: readonly string[] };

const GROUPS: readonly SkillGroup[] = [
  { category: "language", names: ["Python", "JavaScript", "TypeScript", "Java", "C++", "C#", "Go", "Rust", "Kotlin", "Swift", "PHP", "Ruby", "Scala", "R", "MATLAB", "Dart", "Bash"] },
  { category: "frontend", names: ["React", "Next.js", "Angular", "Vue", "Nuxt", "Svelte", "Redux", "Zustand", "HTML", "CSS", "Sass", "Tailwind", "Bootstrap", "Material UI", "jQuery", "Vite", "Webpack", "Responsive Design", "Web Accessibility", "Figma"] },
  { category: "backend", names: ["Node.js", "Express", "NestJS", "FastAPI", "Flask", "Django", "Spring Boot", "Spring", "Laravel", "Ruby on Rails", ".NET", "ASP.NET", "Hibernate", "REST APIs", "GraphQL", "gRPC", "WebSockets", "Microservices", "OAuth", "JWT", "API Design", "System Design", "Message Queues", "Kafka", "RabbitMQ"] },
  { category: "mobile", names: ["React Native", "Flutter", "Android", "iOS", "SwiftUI", "Jetpack Compose"] },
  { category: "database", names: ["SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite", "DynamoDB", "Cassandra", "Elasticsearch", "Firebase", "Supabase", "Oracle", "NoSQL", "Database Design"] },
  { category: "cloud_devops", names: ["AWS", "Azure", "GCP", "Google Cloud", "Docker", "Kubernetes", "Terraform", "CI/CD", "Jenkins", "GitHub Actions", "Linux", "Nginx", "Serverless", "Lambda", "EC2", "S3", "CloudFormation", "Ansible", "Prometheus", "Grafana", "Vercel", "Netlify", "Heroku", "DevOps", "Site Reliability"] },
  { category: "data_ai", names: ["Machine Learning", "Deep Learning", "NLP", "Computer Vision", "LLM", "Generative AI", "Prompt Engineering", "RAG", "LangChain", "TensorFlow", "PyTorch", "Keras", "scikit-learn", "pandas", "NumPy", "Matplotlib", "Data Analysis", "Data Science", "Data Engineering", "ETL", "Spark", "Hadoop", "Airflow", "Power BI", "Tableau", "Excel", "Statistics", "A/B Testing", "Data Visualization", "OpenCV", "Hugging Face", "MLOps", "Feature Engineering", "Reinforcement Learning", "Time Series"] },
  { category: "computer_science", names: ["Data Structures", "Algorithms", "OOP", "Object-Oriented Programming", "Operating Systems", "Computer Networks", "DBMS", "Distributed Systems", "Multithreading", "Concurrency", "Design Patterns"] },
  { category: "testing_quality", names: ["Unit Testing", "Jest", "Cypress", "Playwright", "Selenium", "Pytest", "JUnit", "Test Automation", "TDD", "Code Review", "Debugging"] },
  { category: "tools_practices", names: ["Git", "GitHub", "GitLab", "Jira", "Agile", "Scrum", "Postman", "VS Code", "Streamlit", "Web Scraping", "Chrome Extensions", "Performance Optimization", "Security", "Cryptography", "Blockchain", "Solidity", "Web3"] },
];

export const RESUME_SKILL_NAMES = GROUPS.flatMap((group) => group.names);

const CATEGORY_BY_NAME = new Map(GROUPS.flatMap((group) => group.names.map((name) => [name.toLowerCase(), group.category] as const)));

export function resumeSkillCategory(name: string): ResumeSkillCategory {
  return CATEGORY_BY_NAME.get(name.toLowerCase()) ?? "other";
}

export function findKnownResumeSkills(text: string): string[] {
  return RESUME_SKILL_NAMES.filter((skill) => textHasSkill(text, skill));
}
