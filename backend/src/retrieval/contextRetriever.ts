import {
  portfolioDataUpdatedAt,
  portfolioKnowledge,
  type KnowledgeCategory,
  type KnowledgeChunk,
} from "../data/portfolioKnowledge.js";

export interface ChatMessageLike {
  role: string;
  content: string;
}

export interface RetrievalOptions {
  maxChunks?: number;
  maxCharacters?: number;
}

export interface RetrievalResult {
  chunks: KnowledgeChunk[];
  context: string;
  totalCharacters: number;
}

const DEFAULT_MAX_CHUNKS = 5;
const DEFAULT_MAX_CHARACTERS = 7_000;

const shortUsefulTerms = new Set([
  "3d",
  "ai",
  "ar",
  "c#",
  "c++",
  "ci",
  "ck",
  "css",
  "html",
  "llm",
  "php",
  "qa",
  "sql",
  "ts",
  "ue",
  "ui",
  "ux",
  "vr",
  "xr",
]);

const stopWords = new Set([
  "a",
  "about",
  "all",
  "also",
  "am",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "but",
  "by",
  "build",
  "built",
  "can",
  "could",
  "create",
  "created",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "him",
  "his",
  "how",
  "i",
  "in",
  "include",
  "is",
  "it",
  "me",
  "list",
  "more",
  "of",
  "on",
  "or",
  "please",
  "she",
  "show",
  "so",
  "tell",
  "describe",
  "that",
  "the",
  "their",
  "them",
  "there",
  "they",
  "this",
  "to",
  "use",
  "used",
  "using",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

const genericIntentTerms = new Set([
  "academic",
  "background",
  "bio",
  "candidate",
  "career",
  "company",
  "contact",
  "degree",
  "developer",
  "education",
  "employment",
  "experience",
  "expertise",
  "hobby",
  "hobbies",
  "interest",
  "interests",
  "job",
  "know",
  "lab",
  "main",
  "portfolio",
  "project",
  "projects",
  "qualification",
  "qualified",
  "role",
  "senior",
  "skill",
  "skills",
  "stack",
  "suitable",
  "tech",
  "technologies",
  "technology",
  "work",
]);

const aliases: Record<string, string[]> = {
  "asp.net": ["aspnet"],
  "babylon.js": ["babylon", "babylonjs"],
  "c#": ["csharp"],
  "c++": ["cpp"],
  "current": ["currently"],
  "express.js": ["express", "expressjs"],
  "next.js": ["nextjs"],
  "node.js": ["node", "nodejs"],
  "react": ["reactjs"],
  "remote": ["remotely"],
  "typescript": ["ts"],
  "unreal": ["ue", "ue4", "ue5"],
};

const selfIntroductionPattern =
  /\b(who are you|who is he|about you|about him|yourself|introduce (him|yourself)|what does he do|what do you do)\b/;

const opportunityIntentPattern =
  /\b(fit|fits|hire|hiring|interview\w*|openings?|vacanc(?:y|ies)|recruit\w*|candidates?|job description|opportunit(?:y|ies)|freelanc\w*|contract\w*|clients?|collaborat\w*|partner\w*|product idea|looking for a developer|fill a position)\b/;

const contactIntentPattern =
  /\b(contact|contact form|e-?mail|whats\s?app|phone|call him|reach (?:him|koh|wei zhen)|reach out|get in touch|message him|send (?:him )?(?:a )?message|talk (?:to|with) him|speak (?:to|with) him|connect with him|schedule (?:a )?(?:call|meeting)|set up (?:a )?(?:call|meeting))\b/;

const categoryIntentPatterns: Array<{
  category: KnowledgeCategory;
  patterns: RegExp[];
}> = [
  {
    category: "profile",
    patterns: [
      /\bwho is\b/,
      selfIntroductionPattern,
      /\babout (him|koh|wei zhen)\b/,
      /\b(background|bio|contact|email|github|linkedin|social|location|based)\b/,
    ],
  },
  {
    category: "education",
    patterns: [
      /\b(education|degree|university|college|study|studied|cgpa|certificate|academic)\b/,
    ],
  },
  {
    category: "roles",
    patterns: [
      /\b(professional focus|speciali[sz]ation|type of developer|developer role)\b/,
    ],
  },
  {
    category: "skills",
    patterns: [
      /\b(skill|skills|tech|technology|technologies|stack|framework|language|know|expertise)\w*\b/,
    ],
  },
  {
    category: "experience",
    patterns: [
      /\b(experience|career|employment|employer|company|job|worked|work history|current role|current position|responsibilit)\w*\b/,
      /\b(suitable|qualified|qualification|senior|hire|candidate)\b/,
    ],
  },
  {
    category: "projects",
    patterns: [
      /\b(project|projects|portfolio project|demo|website|showcase|case study)\b/,
      /\b(what|things) (has|did) (he )?(build|make|create)\b/,
    ],
  },
  {
    category: "lab",
    patterns: [/\blab\b/],
  },
  {
    category: "interests",
    patterns: [/\b(interest|interests|hobby|hobbies|fun fact|likes|passion)\w*\b/],
  },
];

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\.(?![a-z0-9])/g, " ")
    .replace(/[^a-z0-9+#.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Map portfolio vocabulary to the English index before punctuation cleanup.
// The original visitor text is always sent to Gemini unchanged.
const queryAliases: [RegExp, string][] = [
  [/你是谁|他是谁|自我介绍|介绍(?:一下|下)?(?:你|他)(?:自己)?(?!的)|个人简介|关于我|[你他]是做什么的|叫什么|姓名|名字|(?:your|his) name/gi, "yourself"],
  [/工作经历|工作经验|职业经历|工作履历|做过哪些工作|工作經驗|工作經歷/g, "work experience"],
  [/(?:目前|现在|现任|当前).{0,6}?(?:公司|工作|任职|职位|做什么)|哪家公司|哪里工作|在哪工作|where does he work|where do you work/gi, "current role"],
  [/联系方式|联系|联络|邮箱|邮件|电话|怎么找|聯絡|聯繫|電郵|電話/g, "contact"],
  [/远程|遠端/g, "remote"],
  [/所在地|住在哪|住哪里|常驻|在哪个城市|在哪里/g, "location"],
  [/招聘|雇用|聘请|招人|招募|找开发|录用/g, "hire"],
  [/合作|合伙|外包|接单|自由职业|兼职/g, "collaboration"],
  [/面试/g, "interview"],
  [/学历|教育|毕业|大学|学位|读书|专业|學歷|大學/g, "education"],
  [/证书|文凭/g, "certificate"],
  [/生日|年龄|几岁|多少岁|how old/gi, "birthday"],
  [/星座/g, "zodiac"],
  [/兴趣|爱好|喜欢/g, "hobby"],
  [/创意乐园|个人项目/g, "playground"],
  [/桌游(?:设计实验室)?|桌遊/g, "board game studio"],
  [/轮圈(?:搭配可视化工具)?|轮毂|輪圈/g, "rim fitment visualizer"],
  [/像素画|像素编辑器/g, "pixel grid studio"],
  [/实验室|實驗室/g, "lab"],
  [/精选/g, "featured"],
  [/品牌展示/g, "branding"],
  [/总体规划/g, "masterplan"],
  [/管理系统/g, "system"],
  [/网站|官网|网页/g, "website"],
  [/平台/g, "platform"],
  [/猫咪纪念册|猫咪年鉴/g, "MeowBook"],
  [/猫捉老鼠/g, "Mekk"],
  [/项目|作品|案例|項目|專案/g, "projects"],
  [/实习/g, "internship"],
  [/经验|经历|工作|任职|公司/g, "experience"],
  [/技能|技术栈?|擅长|熟悉|会用|技術|会什么|编程语言|what can (?:you|he) do/gi, "skills"],
  [/前端/g, "frontend"],
  [/后端|後端/g, "backend"],
  [/全栈/g, "full stack"],
  [/区块链/g, "blockchain"],
  [/虚幻(?:引擎)?/g, "unreal"],
  [/游戏|遊戲/g, "game"],
  [/聊天机器人/g, "chatbot"],
  [/人工智能/g, "AI"],
  [/大语言模型/g, "LLM"],
  [/多智能体/g, "multi-agent"],
  [/虚拟现实/g, "VR"],
  [/增强现实/g, "AR"],
  [/房地产|房产/g, "real estate"],
];

function normalizeQuery(value: string): string {
  const owner = /许伟振|許偉振|\bkoh wei zhen(?:['’]s)?\b/gi;
  const withoutName = value.replace(owner, " ");
  const named = withoutName !== value;
  value = withoutName;
  for (const [pattern, english] of queryAliases) {
    value = value.replace(pattern, ` ${english} `);
  }
  const normalized = normalize(value);
  return named && tokenize(normalized).size === 0 ? "yourself" : normalized;
}

function tokenize(value: string): Set<string> {
  const terms = normalize(value)
    .split(" ")
    .filter(Boolean)
    .filter(
      (term) =>
        !stopWords.has(term) &&
        (term.length >= 3 || shortUsefulTerms.has(term)),
    );

  const expanded = new Set(terms);

  for (const term of terms) {
    if (term.endsWith("ies")) {
      expanded.add(term.slice(0, -3) + "y");
    } else if (term.length > 4 && term.endsWith("s") && !term.endsWith("ss")) {
      expanded.add(term.slice(0, -1));
    }
  }

  const canonicalized = new Set<string>();
  for (const term of expanded) {
    let canonicalTerm = term;

    for (const [canonical, alternatives] of Object.entries(aliases)) {
      if (term === canonical || alternatives.includes(term)) {
        canonicalTerm = canonical;
        break;
      }
    }

    canonicalized.add(canonicalTerm);
  }

  return canonicalized;
}

function getIntentCategories(value: string): Set<KnowledgeCategory> {
  const normalized = normalize(value);
  const categories = new Set<KnowledgeCategory>();

  for (const intent of categoryIntentPatterns) {
    if (intent.patterns.some((pattern) => pattern.test(normalized))) {
      categories.add(intent.category);
    }
  }

  return categories;
}

const searchIndex = portfolioKnowledge.map((chunk) => ({
  chunk,
  title: normalize(chunk.title),
  titleTerms: tokenize(chunk.title),
  contentTerms: tokenize(chunk.content),
  keywordTerms: tokenize(chunk.keywords.join(" ")),
}));

function rankChunks(normalizedQuery: string) {
  if (!normalizedQuery) return [];
  const queryTerms = tokenize(normalizedQuery);
  if (selfIntroductionPattern.test(normalizedQuery)) {
    queryTerms.add("yourself");
  }
  const intentCategories = getIntentCategories(normalizedQuery);
  if (intentCategories.has("lab")) intentCategories.delete("projects");
  if (intentCategories.has("projects") && queryTerms.has("ai")) {
    intentCategories.add("lab");
  }
  const hasSpecificTerms = [...queryTerms].some(
    (term) => !genericIntentTerms.has(term),
  );
  const scoringTerms = hasSpecificTerms
    ? [...queryTerms].filter((term) => !genericIntentTerms.has(term))
    : [...queryTerms];
  const candidates = !hasSpecificTerms && intentCategories.size > 0
    ? searchIndex.filter(({ chunk }) => intentCategories.has(chunk.category))
    : searchIndex;
  return candidates.map(({ chunk, title, titleTerms, contentTerms, keywordTerms }) => {
    let score = normalizedQuery.includes(title) && title.length >= 4 ? 18 : 0;
    for (const term of scoringTerms) {
      if (titleTerms.has(term)) score += 7;
      if (keywordTerms.has(term)) score += 6;
      if (contentTerms.has(term)) score += 2.5;
    }
    if ((!hasSpecificTerms || score > 0) && intentCategories.has(chunk.category)) {
      score += 12;
    }
    if (score > 0) score += (chunk.priority ?? 0) / 10;
    return { chunk, score };
  }).filter(({ score }) => score >= 3)
    .sort((left, right) => right.score - left.score);
}

const topicNames = searchIndex
  .filter(({ chunk }) => ["projects", "lab", "experience"].includes(chunk.category))
  .map(({ title }) => title.replace(/^.* at /, ""));

function followsUp(current: string, query: string): boolean {
  // Explicit topics win even in questions like "MeowBook 有链接吗？".
  if (contactIntentPattern.test(query) || /\b(linkedin|social)\b/.test(query)) return false;
  if (topicNames.some(name => query.includes(name))) return false;

  return /\b(there|that project|this project|its|it|those|tell me more|go on|continue|what about that|links?|url|tech stack|which database|what database|(?:which|what) technologies did he use)\b/i.test(current)
    || /它|这个|那个|该项目|刚才|继续|详细点|再说说|用的什么技术|用了哪些技术|技术栈|链接|网址|怎么体验|数据库|在那里|在那儿|这家公司|负责什么/.test(current);
}

function searchQuery(messages: ChatMessageLike[], query: string): string {
  // Only explicit follow-ups inherit a topic. Assistant text (including the
  // local welcome and error messages) must never supply relevance evidence.
  if (!followsUp(messages[messages.length - 1]?.content ?? "", query)) return query;
  for (const message of messages.slice(-13, -1).reverse()) {
    if (message.role !== "user") continue;
    const topic = normalizeQuery(message.content);
    if (followsUp(message.content, topic)) continue;
    // Rank the subject itself. Generic words like "database" or "project link"
    // would otherwise bring in unrelated tech skills or other projects.
    return topic || query;
  }
  return query;
}

function formatContext(chunks: KnowledgeChunk[]): string {
  const header = [
    "RETRIEVED PORTFOLIO DATA",
    `Portfolio data last updated: ${portfolioDataUpdatedAt}`,
  ].join("\n");

  if (chunks.length === 0) {
    return `${header}\nRESPONSE GUIDANCE\nRespond naturally and helpfully. For general questions, answer normally. If answering would require an unsupported claim about Koh Wei Zhen, do not invent facts; briefly pivot to a related portfolio topic or suggest a useful follow-up question. Do not use a generic missing-information apology.`;
  }

  const entries = chunks.map(
    (chunk) => `\n[${chunk.title}]\n${chunk.content}`,
  );

  return `${header}\n${entries.join("\n")}`;
}

export function retrieveRelevantContext(
  messages: ChatMessageLike[],
  options: RetrievalOptions = {},
): RetrievalResult {
  const currentMessage = messages[messages.length - 1]?.content ?? "";
  const maxChunks = Math.max(1, options.maxChunks ?? DEFAULT_MAX_CHUNKS);
  const maxCharacters = Math.max(
    500,
    options.maxCharacters ?? DEFAULT_MAX_CHARACTERS,
  );

  const normalizedCurrentMessage = normalizeQuery(currentMessage);
  const ranked = rankChunks(searchQuery(messages, normalizedCurrentMessage));

  const selected: KnowledgeChunk[] = [];
  const bestScore = ranked[0]?.score ?? 0;
  const hasOpportunityIntent = opportunityIntentPattern.test(
    normalizedCurrentMessage,
  );
  const hasContactIntent = contactIntentPattern.test(normalizedCurrentMessage);

  const addChunk = (chunk: KnowledgeChunk): boolean => {
    if (
      selected.length >= maxChunks ||
      selected.some((selectedChunk) => selectedChunk.id === chunk.id)
    ) {
      return false;
    }

    if (formatContext([...selected, chunk]).length > maxCharacters) {
      return false;
    }

    selected.push(chunk);
    return true;
  };

  // Contact details must be available whenever a visitor explicitly wants to
  // reach Koh Wei Zhen or is exploring an opportunity that should lead to a
  // real conversation. Add them first so the context limit cannot omit them.
  if (hasContactIntent || hasOpportunityIntent) {
    const contactChunk = portfolioKnowledge.find(
      (chunk) => chunk.id === "profile-contact",
    );

    if (contactChunk) {
      addChunk(contactChunk);
    }
  }

  for (const { chunk, score } of ranked) {
    if (score < bestScore * 0.5) {
      break;
    }

    if (selected.length >= maxChunks) {
      break;
    }

    addChunk(chunk);
  }

  // Opportunity questions may contain no technology or employer names to
  // match against. Fill any spare context with a balanced overview so job,
  // project, and collaboration advice stays grounded in real evidence.
  if (hasOpportunityIntent) {
    const overviewCategories: KnowledgeCategory[] = [
      "roles",
      "experience",
      "projects",
    ];

    const overviewByCategory = overviewCategories.map((category) =>
      portfolioKnowledge
        .filter((chunk) => chunk.category === category)
        .sort(
          (left, right) => (right.priority ?? 0) - (left.priority ?? 0),
        ),
    );

    for (let index = 0; selected.length < maxChunks; index += 1) {
      let foundChunk = false;

      for (const categoryChunks of overviewByCategory) {
        const chunk = categoryChunks[index];
        if (chunk) {
          foundChunk = true;
          addChunk(chunk);
        }

        if (selected.length >= maxChunks) {
          break;
        }
      }

      if (!foundChunk) {
        break;
      }
    }
  }

  const currentTerms = tokenize(normalizedCurrentMessage);
  const isSpecificSkillQuestion =
    getIntentCategories(normalizedCurrentMessage).has("skills") &&
    [...currentTerms].some((term) => !genericIntentTerms.has(term));

  if (isSpecificSkillQuestion && selected.some((chunk) => chunk.category === "skills")) {
    const relatedExperience = ranked.find(
      ({ chunk }) => chunk.category === "experience",
    );

    if (relatedExperience) {
      addChunk(relatedExperience.chunk);
    }
  }

  const context = formatContext(selected);

  return {
    chunks: selected,
    context,
    totalCharacters: context.length,
  };
}
