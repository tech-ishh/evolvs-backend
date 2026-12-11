// import "dotenv/config";

// import { Temporal } from "@js-temporal/polyfill";
// import { readFile } from "node:fs/promises";
// import { resolve } from "node:path";

// if (!("Temporal" in globalThis)) {
//   Object.defineProperty(globalThis, "Temporal", {
//     value: Temporal,
//     writable: true,
//     configurable: true,
//   });
// }

// import postgres from "@prisma/orm-postgres/runtime";
// import contractJson from "./contract.json";

// const db = postgres({
//   contractJson,
//   url: process.env.DATABASE_URL!,
// });

// // ================================
// // IDENTITY TYPES
// // ================================

// const identities = [
//   { name: "Student", slug: "student" },
//   { name: "Builder", slug: "builder" },
//   { name: "Creator", slug: "creator" },
//   { name: "Developer", slug: "developer" },
//   { name: "Designer", slug: "designer" },
//   { name: "Entrepreneur", slug: "entrepreneur" },
//   { name: "Researcher", slug: "researcher" },
//   { name: "Professional", slug: "professional" },
//   { name: "Freelancer", slug: "freelancer" },
//   { name: "Educator", slug: "educator" },
//   { name: "Artist", slug: "artist" },
//   { name: "Explorer", slug: "explorer" },
//   { name: "Other", slug: "other" },
// ];

// // ================================
// // CURIOSITY / SKILL DATA
// // ================================

// const skillCategories = [
//   {
//     name: "Technology",
//     slug: "technology",
//     skills: [
//       "Python",
//       "JavaScript",
//       "AI/ML",
//       "Cybersecurity",
//       "Cloud",
//       "DevOps",
//       "Web Development",
//     ],
//   },
//   {
//     name: "Design & Creative",
//     slug: "design-creative",
//     skills: [
//       "UI/UX",
//       "Graphic Design",
//       "Illustration",
//       "3D",
//       "Animation",
//       "Architecture",
//     ],
//   },
//   {
//     name: "Media & Content",
//     slug: "media-content",
//     skills: [
//       "Photography",
//       "Videography",
//       "Filmmaking",
//       "Editing",
//       "Storytelling",
//       "Copywriting",
//     ],
//   },
//   {
//     name: "Business & Entrepreneurship",
//     slug: "business-entrepreneurship",
//     skills: [
//       "Entrepreneurship",
//       "Product Management",
//       "Sales",
//       "Marketing",
//       "Negotiation",
//     ],
//   },
//   {
//     name: "Finance & Economics",
//     slug: "finance-economics",
//     skills: [
//       "Investing",
//       "Financial Analysis",
//       "Economics",
//       "Accounting",
//       "Personal Finance",
//     ],
//   },
//   {
//     name: "Science & Research",
//     slug: "science-research",
//     skills: [
//       "Physics",
//       "Biology",
//       "Chemistry",
//       "Mathematics",
//       "Research Methodology",
//     ],
//   },
//   {
//     name: "Thinking & Intellectual",
//     slug: "thinking-intellectual",
//     skills: [
//       "Critical Thinking",
//       "Problem Solving",
//       "Logic",
//       "Philosophy",
//       "Decision Making",
//     ],
//   },
//   {
//     name: "Communication",
//     slug: "communication",
//     skills: [
//       "Public Speaking",
//       "Debate",
//       "Writing",
//       "Presentation",
//       "Communication",
//     ],
//   },
//   {
//     name: "Languages & Culture",
//     slug: "languages-culture",
//     skills: [
//       "English",
//       "Hindi",
//       "Gujarati",
//       "Spanish",
//       "Japanese",
//       "Translation",
//     ],
//   },
//   {
//     name: "Arts & Performance",
//     slug: "arts-performance",
//     skills: [
//       "Music",
//       "Singing",
//       "Guitar",
//       "Piano",
//       "Dance",
//       "Acting",
//       "Theatre",
//     ],
//   },
//   {
//     name: "Practical & Craft",
//     slug: "practical-craft",
//     skills: [
//       "Woodworking",
//       "Electronics",
//       "Welding",
//       "Cooking",
//       "Gardening",
//       "DIY",
//     ],
//   },
//   {
//     name: "Physical & Outdoor",
//     slug: "physical-outdoor",
//     skills: [
//       "Running",
//       "Cycling",
//       "Trekking",
//       "Swimming",
//       "Yoga",
//       "Martial Arts",
//     ],
//   },
//   {
//     name: "Leadership & Social",
//     slug: "leadership-social",
//     skills: [
//       "Leadership",
//       "Teamwork",
//       "Mentoring",
//       "Community Building",
//     ],
//   },
//   {
//     name: "Education & Teaching",
//     slug: "education-teaching",
//     skills: [
//       "Teaching",
//       "Tutoring",
//       "Curriculum Design",
//       "Knowledge Sharing",
//     ],
//   },
//   {
//     name: "Life & Personal Development",
//     slug: "life-personal-development",
//     skills: [
//       "Time Management",
//       "Productivity",
//       "Habit Building",
//       "Goal Setting",
//     ],
//   },
// ];

// // ================================
// // COLLEGE / SCHOOL DATA TYPES
// // ================================

// type CollegeSeedRecord = {
//   name: string;
//   slug: string;
//   sourceId: string | null;
// };

// type SchoolSeedRecord = {
//   name: string;
//   slug: string;
// };

// // ================================
// // MAIN
// // ================================

// async function main() {
//   await db.connect();

//   // ----------------------------
//   // Identity Types
//   // ----------------------------

//   for (const identity of identities) {
//     await db.orm.public.IdentityType.upsert({
//       create: identity,
//       update: {},
//       conflictOn: {
//         slug: identity.slug,
//       },
//     });
//   }

//   console.log("✅ Identity types seeded successfully");

//   // ----------------------------
//   // Skill Categories + Skills
//   // ----------------------------

//   for (const [categoryIndex, category] of skillCategories.entries()) {
//     const skillCategory = await db.orm.public.SkillCategory.upsert({
//       create: {
//         name: category.name,
//         slug: category.slug,
//         sortOrder: categoryIndex,
//         isActive: true,
//       },
//       update: {
//         name: category.name,
//         sortOrder: categoryIndex,
//         isActive: true,
//       },
//       conflictOn: {
//         slug: category.slug,
//       },
//     });

//     for (const skillName of category.skills) {
//       const skillSlug = skillName
//         .toLowerCase()
//         .replace(/&/g, "and")
//         .replace(/[^a-z0-9]+/g, "-")
//         .replace(/^-|-$/g, "");

//       await db.orm.public.Skill.upsert({
//         create: {
//           categoryId: skillCategory.id,
//           name: skillName,
//           slug: skillSlug,
//           isActive: true,
//         },
//         update: {
//           categoryId: skillCategory.id,
//           name: skillName,
//           slug: skillSlug,
//           isActive: true,
//         },
//         conflictOn: {
//           slug: skillSlug,
//         },
//       });
//     }
//   }

//   console.log("✅ Skill categories and skills seeded successfully");

//   // ----------------------------
//   // Colleges
//   // ----------------------------

//   const collegesPath = resolve(
//     process.cwd(),
//     "prisma",
//     "data",
//     "colleges.json"
//   );

//   const colleges = JSON.parse(
//     await readFile(collegesPath, "utf-8")
//   ) as CollegeSeedRecord[];

//   console.log(`📚 Starting college seed: ${colleges.length} records`);

//   let collegeCount = 0;

//   for (const college of colleges) {
//     await db.orm.public.College.upsert({
//       create: {
//         name: college.name,
//         slug: college.slug,
//         sourceId: college.sourceId,
//       },
//       update: {
//         name: college.name,
//         sourceId: college.sourceId,
//       },
//       conflictOn: {
//         slug: college.slug,
//       },
//     });

//     collegeCount++;

//     if (collegeCount % 1000 === 0) {
//       console.log(`📚 Colleges processed: ${collegeCount}/${colleges.length}`);
//     }
//   }

//   console.log(`✅ Colleges seeded successfully: ${collegeCount}`);

//   // ----------------------------
//   // Schools
//   // ----------------------------

//   const schoolsPath = resolve(
//     process.cwd(),
//     "prisma",
//     "data",
//     "schools.json"
//   );

//   const schools = JSON.parse(
//     await readFile(schoolsPath, "utf-8")
//   ) as SchoolSeedRecord[];

//   console.log(`🏫 Starting school seed: ${schools.length} records`);

//   let schoolCount = 0;

//   for (const school of schools) {
//     await db.orm.public.School.upsert({
//       create: {
//         name: school.name,
//         slug: school.slug,
//       },
//       update: {
//         name: school.name,
//       },
//       conflictOn: {
//         slug: school.slug,
//       },
//     });

//     schoolCount++;

//     if (schoolCount % 1000 === 0) {
//       console.log(`🏫 Schools processed: ${schoolCount}/${schools.length}`);
//     }
//   }

//   console.log(`✅ Schools seeded successfully: ${schoolCount}`);
// }

// // ================================
// // RUN
// // ================================

// main()
//   .catch((error) => {
//     console.error("❌ Seed failed:", error);
//     process.exit(1);
//   })
//   .finally(async () => {
//     await db.close();
//   });



import "dotenv/config";

import { Temporal } from "@js-temporal/polyfill";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import postgres from "@prisma/orm-postgres/runtime";
import contractJson from "./contract.json";

// =====================================
// TEMPORAL POLYFILL
// =====================================

if (!("Temporal" in globalThis)) {
  Object.defineProperty(globalThis, "Temporal", {
    value: Temporal,
    writable: true,
    configurable: true,
  });
}

// =====================================
// DATABASE
// =====================================

const db = postgres({
  contractJson,
  url: process.env.DATABASE_URL!,
});

const BATCH_SIZE = 500;

// =====================================
// IDENTITY TYPES
// =====================================

const identities = [
  { name: "Student", slug: "student" },
  { name: "Builder", slug: "builder" },
  { name: "Creator", slug: "creator" },
  { name: "Developer", slug: "developer" },
  { name: "Designer", slug: "designer" },
  { name: "Entrepreneur", slug: "entrepreneur" },
  { name: "Researcher", slug: "researcher" },
  { name: "Professional", slug: "professional" },
  { name: "Freelancer", slug: "freelancer" },
  { name: "Educator", slug: "educator" },
  { name: "Artist", slug: "artist" },
  { name: "Explorer", slug: "explorer" },
  { name: "Other", slug: "other" },
];

// =====================================
// SKILL CATEGORIES
// =====================================

const skillCategories = [
  {
    name: "Technology",
    slug: "technology",
    skills: [
      "Python",
      "JavaScript",
      "AI/ML",
      "Cybersecurity",
      "Cloud",
      "DevOps",
      "Web Development",
    ],
  },
  {
    name: "Design & Creative",
    slug: "design-creative",
    skills: [
      "UI/UX",
      "Graphic Design",
      "Illustration",
      "3D",
      "Animation",
      "Architecture",
    ],
  },
  {
    name: "Media & Content",
    slug: "media-content",
    skills: [
      "Photography",
      "Videography",
      "Filmmaking",
      "Editing",
      "Storytelling",
      "Copywriting",
    ],
  },
  {
    name: "Business & Entrepreneurship",
    slug: "business-entrepreneurship",
    skills: [
      "Entrepreneurship",
      "Product Management",
      "Sales",
      "Marketing",
      "Negotiation",
    ],
  },
  {
    name: "Finance & Economics",
    slug: "finance-economics",
    skills: [
      "Investing",
      "Financial Analysis",
      "Economics",
      "Accounting",
      "Personal Finance",
    ],
  },
  {
    name: "Science & Research",
    slug: "science-research",
    skills: [
      "Physics",
      "Biology",
      "Chemistry",
      "Mathematics",
      "Research Methodology",
    ],
  },
  {
    name: "Thinking & Intellectual",
    slug: "thinking-intellectual",
    skills: [
      "Critical Thinking",
      "Problem Solving",
      "Logic",
      "Philosophy",
      "Decision Making",
    ],
  },
  {
    name: "Communication",
    slug: "communication",
    skills: [
      "Public Speaking",
      "Debate",
      "Writing",
      "Presentation",
      "Communication",
    ],
  },
  {
    name: "Languages & Culture",
    slug: "languages-culture",
    skills: [
      "English",
      "Hindi",
      "Gujarati",
      "Spanish",
      "Japanese",
      "Translation",
    ],
  },
  {
    name: "Arts & Performance",
    slug: "arts-performance",
    skills: [
      "Music",
      "Singing",
      "Guitar",
      "Piano",
      "Dance",
      "Acting",
      "Theatre",
    ],
  },
  {
    name: "Practical & Craft",
    slug: "practical-craft",
    skills: [
      "Woodworking",
      "Electronics",
      "Welding",
      "Cooking",
      "Gardening",
      "DIY",
    ],
  },
  {
    name: "Physical & Outdoor",
    slug: "physical-outdoor",
    skills: [
      "Running",
      "Cycling",
      "Trekking",
      "Swimming",
      "Yoga",
      "Martial Arts",
    ],
  },
  {
    name: "Leadership & Social",
    slug: "leadership-social",
    skills: [
      "Leadership",
      "Teamwork",
      "Mentoring",
      "Community Building",
    ],
  },
  {
    name: "Education & Teaching",
    slug: "education-teaching",
    skills: [
      "Teaching",
      "Tutoring",
      "Curriculum Design",
      "Knowledge Sharing",
    ],
  },
  {
    name: "Life & Personal Development",
    slug: "life-personal-development",
    skills: [
      "Time Management",
      "Productivity",
      "Habit Building",
      "Goal Setting",
    ],
  },
];

// =====================================
// DATA TYPES
// =====================================

type CollegeSeedRecord = {
  name: string;
  slug: string;
  sourceId: string | null;
};

type SchoolSeedRecord = {
  name: string;
  slug: string;
};

// =====================================
// HELPERS
// =====================================

function getSkillSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Extract unique slugs from database query results.
 * Validates the returned data to avoid implicit-any
 * and invalid slug values.
 */
function getSlugSet(rows: unknown): Set<string> {
  if (!Array.isArray(rows)) {
    throw new Error("Expected database query to return an array");
  }

  const slugs = new Set<string>();

  for (const row of rows as { slug?: unknown }[]) {
    if (typeof row.slug !== "string") {
      throw new Error("Invalid slug returned from database");
    }

    slugs.add(row.slug);
  }

  return slugs;
}

/**
 * Return only records whose slug does not exist
 * in the database or earlier in the same input list.
 */
function getMissingRecords<T extends { slug: string }>(
  records: T[],
  existingSlugs: Set<string>
): T[] {
  const seen = new Set(existingSlugs);
  const missing: T[] = [];

  for (const record of records) {
    if (seen.has(record.slug)) {
      continue;
    }

    missing.push(record);
    seen.add(record.slug);
  }

  return missing;
}

/**
 * Insert records in batches.
 * createAll returns the rows actually created,
 * so the count reflects inserted records.
 */
async function insertInBatches<T>(
  records: T[],
  insertBatch: (batch: T[]) => Promise<unknown[]>,
  label: string
): Promise<number> {
  let inserted = 0;

  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE);

    const createdRecords = await insertBatch(batch);

    inserted += createdRecords.length;

    console.log(
      `   ${label}: ${inserted}/${records.length} inserted`
    );
  }

  return inserted;
}

// =====================================
// MAIN
// =====================================

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing in environment variables");
  }

  await db.connect();

  console.log("\n=================================");
  console.log("🚀 DATABASE-BASED SEED STARTED");
  console.log("=================================\n");

  try {
    // =================================
    // 1. IDENTITY TYPES
    // =================================

    console.log("🔍 Checking IdentityType table...");

    const existingIdentities =
      await db.orm.public.IdentityType
        .select("slug")
        .all();

    const identitySlugs = getSlugSet(existingIdentities);

    const missingIdentities = getMissingRecords(
      identities,
      identitySlugs
    );

    console.log(
      `   Existing: ${identitySlugs.size} | Missing: ${missingIdentities.length}`
    );

    const insertedIdentities = await insertInBatches(
      missingIdentities,
      async (batch) => {
        return await db.orm.public.IdentityType.createAll(batch, {
          onConflict: "skip",
          conflictOn: ["slug"],
        });
      },
      "Identities"
    );

    console.log(
      `✅ IdentityType completed. Newly added: ${insertedIdentities}\n`
    );

    // =================================
    // 2. SKILL CATEGORIES
    // =================================

    console.log("🔍 Checking SkillCategory table...");

    const existingCategories =
      await db.orm.public.SkillCategory
        .select("slug")
        .all();

    const categorySlugs = getSlugSet(existingCategories);

    const missingCategories = getMissingRecords(
      skillCategories,
      categorySlugs
    );

    console.log(
      `   Existing: ${categorySlugs.size} | Missing: ${missingCategories.length}`
    );

    const insertedCategories = await insertInBatches(
      missingCategories.map((category) => ({
        name: category.name,
        slug: category.slug,
        sortOrder: skillCategories.findIndex(
          (item) => item.slug === category.slug
        ),
        isActive: true,
      })),
      async (batch) => {
        return await db.orm.public.SkillCategory.createAll(batch, {
          onConflict: "skip",
          conflictOn: ["slug"],
        });
      },
      "Skill categories"
    );

    console.log(
      `✅ SkillCategory completed. Newly added: ${insertedCategories}\n`
    );

    // =================================
    // 3. SKILLS
    // =================================

    console.log("🔍 Checking Skill table...");

    const existingSkills =
      await db.orm.public.Skill
        .select("slug")
        .all();

    const skillSlugs = getSlugSet(existingSkills);

    const allSkillRecords: {
      categoryId: number;
      name: string;
      slug: string;
      isActive: boolean;
    }[] = [];

    for (const category of skillCategories) {
      const savedCategory = await db.orm.public.SkillCategory
        .where({ slug: category.slug })
        .first();

      if (!savedCategory) {
        throw new Error(
          `SkillCategory not found after seeding: ${category.slug}`
        );
      }

      const categoryId = savedCategory.id;

      if (typeof categoryId !== "number") {
        throw new Error(
          `Invalid SkillCategory ID for: ${category.slug}`
        );
      }

      for (const skillName of category.skills) {
        const skillSlug = getSkillSlug(skillName);

        if (skillSlugs.has(skillSlug)) {
          continue;
        }

        allSkillRecords.push({
          categoryId,
          name: skillName,
          slug: skillSlug,
          isActive: true,
        });

        // Prevent duplicate slugs within the input data.
        skillSlugs.add(skillSlug);
      }
    }

    console.log(
      `   Existing: ${existingSkills.length} | Missing: ${allSkillRecords.length}`
    );

    const insertedSkills = await insertInBatches(
      allSkillRecords,
      async (batch) => {
        return await db.orm.public.Skill.createAll(batch, {
          onConflict: "skip",
          conflictOn: ["slug"],
        });
      },
      "Skills"
    );

    console.log(
      `✅ Skill completed. Newly added: ${insertedSkills}\n`
    );

    // =================================
    // 4. COLLEGES
    // =================================

    console.log("🔍 Checking College table...");

    const collegesPath = resolve(
      process.cwd(),
      "prisma",
      "data",
      "colleges.json"
    );

    const colleges = JSON.parse(
      await readFile(collegesPath, "utf-8")
    ) as CollegeSeedRecord[];

    const existingColleges =
      await db.orm.public.College
        .select("slug")
        .all();

    const collegeSlugs = getSlugSet(existingColleges);

    const missingColleges = getMissingRecords(
      colleges,
      collegeSlugs
    );

    console.log(
      `   JSON records: ${colleges.length}`
    );

    console.log(
      `   Existing: ${collegeSlugs.size} | Missing: ${missingColleges.length}`
    );

    const insertedColleges = await insertInBatches(
      missingColleges.map((college) => ({
        name: college.name,
        slug: college.slug,
        sourceId: college.sourceId,
      })),
      async (batch) => {
        return await db.orm.public.College.createAll(batch, {
          onConflict: "skip",
          conflictOn: ["slug"],
        });
      },
      "Colleges"
    );

    console.log(
      `✅ College completed. Newly added: ${insertedColleges}\n`
    );

    // =================================
    // 5. SCHOOLS
    // =================================

    console.log("🔍 Checking School table...");

    const schoolsPath = resolve(
      process.cwd(),
      "prisma",
      "data",
      "schools.json"
    );

    const schools = JSON.parse(
      await readFile(schoolsPath, "utf-8")
    ) as SchoolSeedRecord[];

    const existingSchools =
      await db.orm.public.School
        .select("slug")
        .all();

    const schoolSlugs = getSlugSet(existingSchools);

    const missingSchools = getMissingRecords(
      schools,
      schoolSlugs
    );

    console.log(
      `   JSON records: ${schools.length}`
    );

    console.log(
      `   Existing: ${schoolSlugs.size} | Missing: ${missingSchools.length}`
    );

    const insertedSchools = await insertInBatches(
      missingSchools.map((school) => ({
        name: school.name,
        slug: school.slug,
      })),
      async (batch) => {
        return await db.orm.public.School.createAll(batch, {
          onConflict: "skip",
          conflictOn: ["slug"],
        });
      },
      "Schools"
    );

    console.log(
      `✅ School completed. Newly added: ${insertedSchools}\n`
    );

    // =================================
    // FINAL SUMMARY
    // =================================

    console.log("\n=================================");
    console.log("🎉 SEED PROCESS COMPLETED");
    console.log("=================================");

    console.log(`Identity types added: ${insertedIdentities}`);
    console.log(`Skill categories added: ${insertedCategories}`);
    console.log(`Skills added: ${insertedSkills}`);
    console.log(`Colleges added: ${insertedColleges}`);
    console.log(`Schools added: ${insertedSchools}`);

    console.log("=================================\n");
  } finally {
    await db.close();
  }
}

// =====================================
// RUN
// =====================================

main().catch((error) => {
  console.error("\n❌ Seed failed:", error);
  process.exitCode = 1;
});