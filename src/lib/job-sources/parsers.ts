import {
  classifyJobLocation, cleanLine, cleanText, finalizePosting, htmlToPlainText, httpsUrl, isoDate, normalizeEmploymentType,
} from "./normalize";
import type { JobSource, NormalizedJobPosting } from "./types";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function keep(postings: Array<NormalizedJobPosting | null>): NormalizedJobPosting[] {
  return postings.filter((posting): posting is NormalizedJobPosting => posting !== null);
}

// GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true
export function parseGreenhouseJobs(payload: unknown, source: Pick<JobSource, "companyName">): NormalizedJobPosting[] {
  return keep(records(record(payload).jobs).map((job) => {
    const location = cleanLine(record(job.location).name, 300);
    const offices = records(job.offices).map((office) => cleanLine(office.location, 300) ?? cleanLine(office.name, 300));
    return finalizePosting({
      externalId: String(job.id ?? ""),
      title: String(job.title ?? ""),
      company: source.companyName,
      location,
      employmentType: null,
      department: cleanLine(records(job.departments)[0]?.name, 160),
      applyUrl: httpsUrl(job.absolute_url) ?? "",
      description: htmlToPlainText(typeof job.content === "string" ? job.content : "", { entityEncoded: true }),
      postedAt: isoDate(job.first_published) ?? isoDate(job.updated_at),
    }, classifyJobLocation({ locations: [location, ...offices] }));
  }));
}

// GET https://api.lever.co/v0/postings/{token}?mode=json
export function parseLeverPostings(payload: unknown, source: Pick<JobSource, "companyName">): NormalizedJobPosting[] {
  return keep((Array.isArray(payload) ? payload : []).map(record).map((job) => {
    const categories = record(job.categories);
    const locations = [cleanLine(categories.location, 300), ...strings(categories.allLocations)];
    const sections = records(job.lists).map((list) => {
      const heading = cleanLine(list.text, 200);
      const body = htmlToPlainText(typeof list.content === "string" ? `<ul>${list.content}</ul>` : "");
      return [heading, body].filter(Boolean).join("\n");
    });
    const description = cleanText([
      typeof job.descriptionPlain === "string" ? job.descriptionPlain : htmlToPlainText(String(job.description ?? "")),
      ...sections,
      typeof job.additionalPlain === "string" ? job.additionalPlain : "",
    ].filter(Boolean).join("\n\n"));
    return finalizePosting({
      externalId: String(job.id ?? ""),
      title: String(job.text ?? ""),
      company: source.companyName,
      location: [...new Set(locations.filter(Boolean))].join(", ") || null,
      employmentType: normalizeEmploymentType(categories.commitment),
      department: cleanLine(categories.team, 160) ?? cleanLine(categories.department, 160),
      applyUrl: httpsUrl(job.hostedUrl) ?? httpsUrl(job.applyUrl) ?? "",
      description,
      postedAt: isoDate(job.createdAt),
    }, classifyJobLocation({ locations, countryCode: cleanLine(job.country, 8), remoteFlag: job.workplaceType === "remote" }));
  }));
}

// GET https://api.ashbyhq.com/posting-api/job-board/{token}
export function parseAshbyJobs(payload: unknown, source: Pick<JobSource, "companyName">): NormalizedJobPosting[] {
  return keep(records(record(payload).jobs).map((job) => {
    if (job.isListed === false) return null;
    const secondary = records(job.secondaryLocations);
    const locations = [cleanLine(job.location, 300), ...secondary.map((item) => cleanLine(item.location, 300))];
    const country = cleanLine(record(record(job.address).postalAddress).addressCountry, 80);
    const secondaryCountries = secondary.map((item) => cleanLine(record(record(item.address).postalAddress).addressCountry, 80));
    return finalizePosting({
      externalId: String(job.id ?? ""),
      title: String(job.title ?? ""),
      company: source.companyName,
      location: [...new Set(locations.filter(Boolean))].join(", ") || null,
      employmentType: normalizeEmploymentType(job.employmentType),
      department: cleanLine(job.department, 160) ?? cleanLine(job.team, 160),
      applyUrl: httpsUrl(job.jobUrl) ?? httpsUrl(job.applyUrl) ?? "",
      description: typeof job.descriptionPlain === "string" ? cleanText(job.descriptionPlain) : htmlToPlainText(String(job.descriptionHtml ?? "")),
      postedAt: isoDate(job.publishedAt),
    }, classifyJobLocation({
      locations: [...locations, country, ...secondaryCountries],
      countryCode: country,
      remoteFlag: job.isRemote === true || job.workplaceType === "Remote",
    }));
  }));
}

// GET https://api.adzuna.com/v1/api/jobs/in/search/{page}. Adzuna returns a description snippet
// only, and its licence requires an "Adzuna" label on every listing shown.
export function parseAdzunaResults(payload: unknown): NormalizedJobPosting[] {
  return keep(records(record(payload).results).map((job) => {
    const location = record(job.location);
    const areas = strings(location.area);
    return finalizePosting({
      externalId: String(job.id ?? ""),
      title: String(job.title ?? ""),
      company: cleanLine(record(job.company).display_name, 160) ?? "",
      location: cleanLine(location.display_name, 300),
      employmentType: normalizeEmploymentType(job.contract_time),
      department: cleanLine(record(job.category).label, 160),
      applyUrl: httpsUrl(job.redirect_url) ?? "",
      description: cleanText(typeof job.description === "string" ? job.description : ""),
      postedAt: isoDate(job.created),
    }, classifyJobLocation({ locations: [cleanLine(location.display_name, 300), ...areas], countryCode: "IN" }));
  }));
}
