import assert from "node:assert/strict";
import test from "node:test";
import {
  aboutInfo,
  personalInfo,
  projects,
  playgroundProjects,
  socialLinks,
  timelineSkills,
  workExperiences,
} from "../../frontend/src/data/mockData.ts";
import { portfolioKnowledge } from "../src/data/portfolioKnowledge.js";
import { retrieveRelevantContext } from "../src/retrieval/contextRetriever.js";
import english from "../../frontend/src/i18n/locales/en/interactive.ts";
import chinese from "../../frontend/src/i18n/locales/zh/interactive.ts";
import zhCommon from "../../frontend/src/i18n/locales/zh/common.ts";
import zhPortfolio from "../../frontend/src/i18n/locales/zh/portfolio.ts";

function lookup(content: string) {
  return retrieveRelevantContext([{ role: "user", content }]).chunks;
}

test("profile, education and social links match the published portfolio", () => {
  const profile = lookup("Who are you?")[0].content;
  assert.ok(profile.includes(personalInfo.name));
  assert.ok(profile.includes(zhCommon.identity.name));
  const contact = lookup("How can I contact him?")[0].content;
  for (const value of [personalInfo.email, ...socialLinks.map(link => link.url)]) {
    assert.ok(contact.includes(value), value);
  }
  const education = lookup("他的学历是什么？")[0].content;
  const { universityName, degree, startYear, endYear, cgpa, certificateLink } = aboutInfo.education;
  for (const value of [universityName, degree, startYear, endYear, cgpa, certificateLink]) {
    assert.ok(education.includes(String(value)), String(value));
  }
});

test("Lab queries find every published project by English and Chinese title", () => {
  const lab = lookup("Lab");
  const ids = Object.keys(english.lab).filter(key => key !== "title") as Exclude<keyof typeof english.lab, "title">[];
  assert.equal(lab.length, ids.length);
  for (const id of ids) {
    const title = english.lab[id].title;
    for (const name of [title, chinese.lab[id].title]) {
      const [record] = lookup(name);
      assert.equal(record?.title, title, name);
      assert.equal(record?.category, "lab");
      assert.match(record.content, /https:\/\//);
    }
  }
});

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function searchableText(chunkId: string): string {
  const chunk = portfolioKnowledge.find((candidate) => candidate.id === chunkId);
  assert.ok(chunk, `Missing backend knowledge chunk: ${chunkId}`);
  return normalize([chunk.title, chunk.content, ...chunk.keywords].join(" "));
}

test("backend knowledge includes every skill in the current frontend timeline", () => {
  const knowledge = normalize(
    portfolioKnowledge
      .filter((chunk) => chunk.category === "skills")
      .map((chunk) => [chunk.title, chunk.content, ...chunk.keywords].join(" "))
      .join(" "),
  );

  for (const timelineSkill of timelineSkills) {
    assert.ok(lookup(`Does he know ${timelineSkill.skill}?`).some(c => c.category === "skills"), timelineSkill.skill);
    assert.ok(
      knowledge.includes(normalize(timelineSkill.skill)),
      `Backend knowledge is missing frontend skill: ${timelineSkill.skill}`,
    );
  }
});

test("backend skill knowledge contains no score or proficiency ratings", () => {
  const skillChunks = portfolioKnowledge.filter(
    (chunk) => chunk.category === "skills",
  );
  const skillKnowledge = skillChunks
    .map((chunk) => [chunk.title, chunk.content, ...chunk.keywords].join(" "))
    .join(" ");

  assert.equal(
    skillChunks.some((chunk) => chunk.id === "skills-proficiency"),
    false,
  );
  assert.doesNotMatch(
    skillKnowledge,
    /\b(?:rating|rated|score|proficiency level)\b|out of 5/i,
  );
  assert.doesNotMatch(
    skillKnowledge,
    /\b(?:2017|2018|2019|2020|2021|2022|2023|2024|2025|2026)\b|skill timeline|skills learned/i,
  );
});

test("backend work records match current frontend roles, dates, and technologies", () => {
  const chunkByExperienceId: Record<string, string> = {
    "1": "experience-ck-group",
    "2": "experience-art-wardens",
    "3": "experience-fusionex",
    "4": "experience-gamecode",
    "5": "experience-ministry-xr",
  };

  for (const experience of workExperiences) {
    assert.equal(lookup(experience.company)[0]?.id, chunkByExperienceId[experience.id]);
    const knowledge = searchableText(chunkByExperienceId[experience.id]);
    const expectedValues = [
      experience.position,
      experience.company,
      experience.startDate,
      experience.endDate,
      ...(experience.technologies ?? []),
    ];

    for (const expected of expectedValues) {
      assert.ok(
        knowledge.includes(normalize(expected)),
        `${experience.company} backend record is missing: ${expected}`,
      );
    }
  }
});

test("backend project records cover all frontend project technologies and links", () => {
  const chunkByProjectId: Record<string, string> = {
    "1": "project-guocoland-masterplan",
    "2": "project-guocoland-web",
    "3": "project-causewayz",
    "4": "project-anyara",
    "5": "project-bhp-unreal",
    "6": "project-bhp-web",
    "7": "project-celora-3d",
    "8": "project-celora-branding",
    "9": "project-goprop-platform",
    "10": "project-goprop-landing",
    "11": "project-iskandar-wawari",
    "12": "project-pearlmont",
    "13": "project-bestudio",
  };

  const featured = projects.filter(p => p.featured).map(p => chunkByProjectId[p.id]).sort();
  assert.deepEqual(lookup("有哪些精选项目？").map(c => c.id).sort(), featured);
  for (const project of projects) {
    for (const title of [project.title, zhPortfolio.projects[project.id].title]) {
      assert.equal(lookup(title)[0]?.id, chunkByProjectId[project.id], title);
    }
    const knowledge = searchableText(chunkByProjectId[project.id]);
    const publicUrls = project.links
      .filter((link) => link.type !== "video")
      .map((link) => link.url);

    for (const expected of [...project.technologies, ...publicUrls]) {
      assert.ok(
        knowledge.includes(normalize(expected)),
        `${project.title} backend record is missing: ${expected}`,
      );
    }
  }

  const chunkByPlaygroundId: Record<string, string> = {
    "meow-book": "project-meow-book",
    "1": "project-mekk",
  };

  for (const project of playgroundProjects) {
    assert.equal(lookup(project.title)[0]?.id, chunkByPlaygroundId[project.id]);
    const knowledge = searchableText(chunkByPlaygroundId[project.id]);
    const publicUrls = project.link ? [project.link] : [];

    for (const expected of [...project.technologies, ...publicUrls]) {
      assert.ok(
        knowledge.includes(normalize(expected)),
        `${project.title} backend record is missing: ${expected}`,
      );
    }
  }
});
