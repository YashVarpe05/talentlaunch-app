import type { ResumeReportSnapshot } from "@/lib/resume-report-view-model";

export function ReportResumePreview({ snapshot }: { snapshot?: ResumeReportSnapshot }) {
  if (!snapshot) return null;
  const firstExperience = snapshot.experience[0];
  const firstProject = snapshot.projects[0];

  return (
    <div className="mx-auto mt-4 max-w-lg rounded-xl border border-ui bg-surface/40 p-3" aria-label="Parsed resume preview">
      <div className="mb-3 flex items-center justify-between border-b border-ui pb-2 text-xs text-subtle">
        <span className="font-medium text-muted">Your Resume</span>
        <span className="rounded-md bg-surface px-2 py-1">Parsed preview</span>
      </div>
      <div className="aspect-[8.5/11] overflow-hidden bg-surface px-6 py-5 shadow-sm">
        <div className="border-b-2 border-ui-strong pb-3">
          <p className="text-lg font-bold tracking-tight text-foreground">{snapshot.candidateName || "Resume preview"}</p>
          <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-brand-light">Professional profile</p>
        </div>
        <div className="mt-4 grid grid-cols-[1.45fr_1fr] gap-4">
          <div>
            <p className="border-b border-ui pb-1 text-[9px] font-bold uppercase text-foreground">Experience</p>
            {firstExperience && (
              <div className="mt-2">
                <p className="text-[9px] font-bold text-foreground">{firstExperience.role}</p>
                <p className="text-[8px] text-brand-light">{firstExperience.organization || "Experience"}</p>
                <div className="mt-2 space-y-1">
                  {Array.from({ length: Math.min(3, Math.max(1, firstExperience.bulletCount)) }).map((_, index) => (
                    <div key={index} className="h-1 rounded-full bg-surface-elevated" style={{ width: `${92 - index * 9}%` }} />
                  ))}
                </div>
              </div>
            )}
            {firstProject && (
              <div className="mt-4">
                <p className="border-b border-ui pb-1 text-[9px] font-bold uppercase text-foreground">Projects</p>
                <p className="mt-2 text-[9px] font-bold text-foreground">{firstProject.name}</p>
                <div className="mt-2 h-1 w-4/5 rounded-full bg-surface-elevated" />
              </div>
            )}
          </div>
          <div>
            <p className="border-b border-ui pb-1 text-[9px] font-bold uppercase text-foreground">Skills</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {snapshot.skills.slice(0, 8).map((skill) => (
                <span key={skill.id} className="rounded bg-surface/40 px-1.5 py-1 text-[7px] text-muted">{skill.name}</span>
              ))}
            </div>
            <p className="mt-4 border-b border-ui pb-1 text-[9px] font-bold uppercase text-foreground">Education</p>
            {snapshot.education[0] && (
              <div className="mt-2 space-y-1">
                <p className="text-[8px] font-bold text-foreground">{snapshot.education[0].institution || "Education"}</p>
                <p className="text-[7px] text-subtle">{snapshot.education[0].credential || snapshot.education[0].fieldOfStudy}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
