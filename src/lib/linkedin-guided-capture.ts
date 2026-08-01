export type LinkedInGuidedCapture = {
  profileHeader: string;
  about: string;
  experience: string;
  education: string;
  skills: string;
  projects: string;
  certifications: string;
  recommendations: string;
};

export const EMPTY_LINKEDIN_GUIDED_CAPTURE: LinkedInGuidedCapture = {
  profileHeader: "",
  about: "",
  experience: "",
  education: "",
  skills: "",
  projects: "",
  certifications: "",
  recommendations: "",
};

export function buildLinkedInGuidedCaptureText(sections: LinkedInGuidedCapture): string {
  const blocks = [
    sections.profileHeader.trim(),
    section("About", sections.about),
    section("Experience", sections.experience),
    section("Education", sections.education),
    section("Skills", sections.skills),
    section("Projects", sections.projects),
    section("Certifications", sections.certifications),
    section("Recommendations", sections.recommendations),
  ];
  return blocks.filter(Boolean).join("\n\n");
}

function section(heading: string, value: string): string {
  const content = value.trim();
  return content ? `${heading}\n${content}` : "";
}
