import assert from "node:assert/strict";
import test from "node:test";
import { retrieveRelevantContext } from "./contextRetriever.js";

function retrieve(question: string) {
  return retrieveRelevantContext([{ role: "user", content: question }]);
}

test("Chinese questions retrieve the intended facts with or without the owner's name", () => {
  for (const [question, expected] of [
    ["请介绍一下许伟振", "profile-summary"],
    ["他现在在哪家公司工作？", "experience-ck-group"],
    ["他毕业于哪所大学？", "education-degree"],
    ["他的邮箱是多少？", "profile-contact"],
    ["你有区块链经验吗？", "experience-art-wardens"],
    ["他会用虚幻引擎吗？", "skills-game-3d-xr"],
    ["他有什么兴趣爱好？", "interests-current"],
    ["可以远程工作吗？", "profile-summary"],
    ["Koh Wei Zhen's current employer", "experience-ck-group"],
  ]) {
    assert.equal(retrieve(question).chunks[0]?.id, expected, question);
  }
  assert.equal(retrieve("许伟振的工作经历").chunks.length, 5);
  assert.equal(retrieve("他有 AWS 经验吗？").chunks.length, 0);
  assert.match(retrieve("想请他合作开发游戏，怎么联系？").context, /wa\.me/);
});

test("answer text and the local welcome do not influence the next topic", () => {
  const prior = [
    { role: "assistant", content: "Koh Wei Zhen's experience, projects, role and collaboration" },
    { role: "user", content: "Tell me about his work experience" },
    { role: "assistant", content: "CK Group, Fusionex, PHP, MySQL, React" },
  ];
  for (const content of ["你好", "他是什么学历？", "Does he have AWS experience?"]) {
    assert.deepEqual(
      retrieveRelevantContext([...prior, { role: "user", content }]),
      retrieve(content),
    );
  }
});

test("follow-ups keep the named project across a language switch", () => {
  const questions = ["Tell me about AI Board Game Studio", "它用了什么技术？", "有链接吗？"];
  const result = retrieveRelevantContext(questions.map((content) => ({ role: "user", content })));
  assert.equal(result.chunks[0]?.id, "lab-board-game");
  assert.match(result.context, /github\.com\/didikoh\/ai-board-game-studio/);
});

test("short bilingual follow-ups stay on the last named project, even after a failed reply", () => {
  const messages = [
    { role: "user", content: "What is MeowBook? Answer in one sentence, please." },
    { role: "assistant", content: "MeowBook is a community yearbook for cats." },
  ];
  for (const content of [
    "它用了哪些技术？只列出技术名称。",
    "链接呢？用中文回答。",
    "What tech stack did he use?",
    "Which database?",
    "请给我项目链接。",
    "Can I get a link?",
  ]) {
    messages.push({ role: "user", content });
    const result = retrieveRelevantContext(messages);
    assert.deepEqual(result.chunks.map(chunk => chunk.id), ["project-meow-book"], content);
    messages.push({ role: "assistant", content: "The reply took too long. Please try again." });
  }
  for (const content of ["Anyara Hills 有链接吗？", "What is its URL?"]) {
    messages.push({ role: "user", content });
    assert.equal(retrieveRelevantContext(messages).chunks[0]?.id, "project-anyara");
  }
  messages.push({ role: "user", content: "他的 LinkedIn 链接呢？" });
  assert.equal(retrieveRelevantContext(messages).chunks[0]?.id, "profile-contact");
});

test("Chinese follow-ups about the current job carry over employer evidence", () => {
  const messages = ["许伟振目前在哪里工作？", "他在那里负责什么？"].map(content => ({ role: "user", content }));
  assert.equal(retrieveRelevantContext(messages).chunks[0]?.id, "experience-ck-group");
});

test("section and project names stay distinct from opportunity requests", () => {
  for (const question of ["有哪些 Lab 项目？", "Show me the Lab projects"]) {
    const result = retrieve(question);
    assert.equal(result.chunks.length, 3);
    assert.ok(result.chunks.every((chunk) => chunk.category === "lab"));
  }
  assert.deepEqual(retrieve("Rim Fitment Visualizer").chunks.map(c => c.id), ["lab-rim-fitment"]);
  assert.deepEqual(retrieve("创意乐园").chunks.map(c => c.id).sort(), ["project-mekk", "project-meow-book"]);
  assert.equal(retrieve("AI 桌游设计实验室用什么技术？").chunks[0]?.id, "lab-board-game");
  assert.equal(retrieve("AI projects").chunks.some(c => c.id === "lab-board-game"), true);
});

test("the context limit includes the header and separators and never cuts a record", () => {
  const result = retrieveRelevantContext([{ role: "user", content: "current job" }], { maxCharacters: 500 });
  assert.ok(result.totalCharacters <= 500);
  assert.equal(result.totalCharacters, result.context.length);
  assert.doesNotMatch(result.context, /Software Developer at CK Group/);
});

test("retrieves only the relevant skill group for a specific stack question", () => {
  const result = retrieve("Does he know Next.js and PostgreSQL?");

  assert.deepEqual(
    result.chunks.map((chunk) => chunk.id),
    ["skills-web-application"],
  );
  assert.match(result.context, /Next\.js/);
  assert.match(result.context, /PostgreSQL/);
  assert.doesNotMatch(result.context, /ART WARDENS/);
});

test("retrieves current portfolio work history for a broad experience question", () => {
  const result = retrieve("What is his work experience?");

  assert.equal(result.chunks.length, 5);
  assert.ok(result.chunks.every((chunk) => chunk.category === "experience"));
  assert.equal(result.chunks[0].id, "experience-ck-group");
  assert.match(result.context, /CK Group/);
  assert.doesNotMatch(result.context, /Know Idea/);
});

test("retrieves a named project without sending the whole project catalogue", () => {
  const result = retrieve("Tell me about Anyara Hills");

  assert.deepEqual(
    result.chunks.map((chunk) => chunk.id),
    ["project-anyara"],
  );
  assert.match(result.context, /MHUB/);
  assert.doesNotMatch(result.context, /Causewayz/);
});

test("uses recent turns to resolve a short follow-up", () => {
  const result = retrieveRelevantContext([
    { role: "user", content: "Tell me about Anyara Hills" },
    {
      role: "assistant",
      content: "Anyara Hills is an interactive 3D land platform.",
    },
    { role: "user", content: "What technologies did he use there?" },
  ]);

  assert.ok(result.chunks.some((chunk) => chunk.id === "project-anyara"));
});

test("does not retrieve portfolio records for a greeting", () => {
  const result = retrieve("Hello!");

  assert.equal(result.chunks.length, 0);
  assert.match(result.context, /Respond naturally and helpfully/);
  assert.doesNotMatch(result.context, /No relevant portfolio records/);
});

test("keeps a direct contact lookup focused", () => {
  const result = retrieve("What is his email?");

  assert.deepEqual(
    result.chunks.map((chunk) => chunk.id),
    ["profile-contact"],
  );
});

test("retrieves actionable contact routes for different contact requests", () => {
  for (const question of [
    "How can I contact him?",
    "Can I message him on WhatsApp?",
    "I would like to speak with him",
    "Can we schedule a call?",
  ]) {
    const result = retrieve(question);

    assert.ok(result.chunks.some((chunk) => chunk.id === "profile-contact"));
    assert.match(result.context, /https:\/\/wa\.me\/60182198225/);
    assert.match(result.context, /didikoh@hotmail\.com/);
    assert.match(result.context, /Contact section/);
  }
});

test("treats a self-introduction request as a profile question", () => {
  for (const question of [
    "Tell me about yourself",
    "Who are you?",
    "Please introduce yourself",
    "Tell me about you",
  ]) {
    const result = retrieve(question);

    assert.deepEqual(
      result.chunks.map((chunk) => chunk.id),
      ["profile-summary"],
    );
    assert.match(result.context, /Koh Wei Zhen/);
  }
});

test("does not pull generic work history for an unlisted technology", () => {
  const result = retrieve("Does he have AWS experience?");

  assert.equal(result.chunks.length, 0);
  assert.match(result.context, /suggest a useful follow-up question/);
});

test("keeps a specific experience lookup to the matching employer", () => {
  const result = retrieve("Does he have blockchain experience?");

  assert.deepEqual(
    result.chunks.map((chunk) => chunk.id),
    ["experience-art-wardens"],
  );
});

test("returns only the current employer for a current-work question", () => {
  const result = retrieve("Where does he currently work?");

  assert.deepEqual(
    result.chunks.map((chunk) => chunk.id),
    ["experience-ck-group"],
  );
});

test("returns unscored evidence when asked to rate a skill", () => {
  const result = retrieve("How would you rate his React skill from 1 to 5?");

  assert.ok(result.chunks.some((chunk) => chunk.id === "skills-web-application"));
  assert.doesNotMatch(
    result.context,
    /\b(?:rating|rated|score|level)\b|out of 5/i,
  );
});

test("adds related work experience for a specific skill question", () => {
  const result = retrieve("Does he know React?");

  assert.deepEqual(
    result.chunks.map((chunk) => chunk.id),
    ["skills-web-application", "experience-ck-group"],
  );
});

test("grounds broad job and collaboration questions in portfolio evidence", () => {
  for (const question of [
    "Would he be a good fit for our developer opening?",
    "Can you help me decide whether to interview him?",
    "Would he be interested in collaborating on a new product?",
    "Could he help with a freelance client project?",
  ]) {
    const result = retrieve(question);

    assert.ok(result.chunks.some((chunk) => chunk.id === "roles-focus"));
    assert.ok(result.chunks.some((chunk) => chunk.id === "profile-contact"));
    assert.ok(
      result.chunks.some((chunk) => chunk.category === "experience"),
    );
    assert.ok(result.chunks.some((chunk) => chunk.category === "projects"));
    assert.match(result.context, /Professional focus/);
    assert.match(result.context, /work|developer/i);
  }
});
