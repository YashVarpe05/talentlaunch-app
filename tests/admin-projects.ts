import assert from "node:assert/strict";
import {
  buildProjectExportJson,
  createAdminProjectTemplate,
  duplicateAdminProjectTemplate,
  listAdminProjectDashboard,
  setAdminProjectTemplateActive,
} from "../src/lib/admin-projects";
import { filesToJson } from "../src/lib/project-files";

delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

async function main() {
  const ownerId = `admin-project-test-${Date.now()}`;
  const filesJson = filesToJson([
    { path: "README.md", content: "# Admin Project Accuracy\n" },
    {
      path: "package.json",
      content: JSON.stringify({
        dependencies: { next: "^16.2.9", react: "^19.2.4" },
        devDependencies: { typescript: "^5.0.0" },
      }),
    },
    { path: "src/index.ts", content: "export const ready = true;\n" },
  ]);

  const created = await createAdminProjectTemplate(ownerId, {
    name: "Admin Project Accuracy",
    title: "Admin Project Accuracy",
    description: "A realistic project template used to verify admin project library accuracy.",
    category: "web_dev",
    skills: "React, react, Node.js",
    tags: "Frontend, frontend, AI Tools",
    visibility: "public",
    requiresUnlock: "on",
    priceAmount: "49900",
    priceCurrency: "inr",
    filesJson,
  });

  assert.equal(created.ok, true);
  assert.ok(created.id);

  const dashboard = await listAdminProjectDashboard({ q: "accuracy", sort: "title", pageSize: "5" });
  const template = dashboard.templates.find((item) => item.id === created.id);
  assert.ok(template);
  assert.deepEqual(template.skills, ["React", "Node.js"]);
  assert.deepEqual(template.tags, ["frontend", "ai-tools"]);
  assert.equal(dashboard.summary.totalProjects, 1);
  assert.equal(dashboard.summary.filteredProjects, 1);
  assert.equal(dashboard.summary.publishedProjects, 1);
  assert.equal(dashboard.summary.totalTags, 2);
  assert.equal(dashboard.pagination.totalItems, 1);

  const exported = buildProjectExportJson(template);
  assert.equal(exported.projectName, "admin-project-accuracy");
  assert.equal(exported.readme, "# Admin Project Accuracy\n");
  assert.deepEqual(exported.fileStructure, ["package.json", "README.md", "src/index.ts"]);
  assert.equal(exported.dependencies.next, "^16.2.9");

  const duplicated = await duplicateAdminProjectTemplate(ownerId, template.id);
  assert.equal(duplicated.ok, true);
  assert.ok(duplicated.id);

  const drafts = await listAdminProjectDashboard({ status: "draft", pageSize: "10" });
  const draftCopy = drafts.templates.find((item) => item.id === duplicated.id);
  assert.ok(draftCopy);
  assert.equal(draftCopy.is_active, false);

  const published = await setAdminProjectTemplateActive(draftCopy.id, true);
  assert.equal(published.ok, true);
  const active = await listAdminProjectDashboard({ status: "published", pageSize: "10" });
  assert.ok(active.templates.some((item) => item.id === draftCopy.id && item.is_active));

  console.log("admin project library tests passed");
}

void main();
