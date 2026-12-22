import { AccountStatus, AccountType, PrismaClient } from "@prisma/client";
import * as argon2 from "argon2";

const prisma = new PrismaClient();

const ROLES = [
  { code: "SUPER_ADMIN", name: "Super Admin", description: "Full platform access" },
  { code: "STAFF", name: "Staff", description: "Staff / teacher access" },
  { code: "STUDENT", name: "Student", description: "Student learner" },
  { code: "INTERN", name: "Intern", description: "Intern learner" },
] as const;

const DEPARTMENTS = [
  "Management",
  "Training Faculty",
  "HR / Ops",
  "Mobile Interns",
  "Backend Interns",
  "Paid Training",
  "Development",
  "Design",
  "Marketing",
  "HR",
];

const BATCHES = [
  { code: "FV-STU-FLUTTER", name: "Flutter Students" },
  { code: "FV-STU-MERN", name: "MERN Students" },
  { code: "FV-STU-NEXT", name: "Next.js Students" },
  { code: "FV-INTERN-A", name: "Flutter Interns A" },
  { code: "FV-INTERN-B", name: "MERN Interns B" },
  { code: "FV-FLUTTER-NOV-26", name: "Flutter Nov 26" },
  { code: "FV-MERN-OCT-26", name: "MERN Oct 26" },
  { code: "FV-NEXT-NOV-26", name: "Next Nov 26" },
];

const COURSE_CATEGORIES = [
  { name: "Programming", icon: "code", sortOrder: 1 },
  { name: "Flutter Development", icon: "phone_android", sortOrder: 2 },
  { name: "Web Development", icon: "web", sortOrder: 3 },
  { name: "UI/UX Design", icon: "design_services", sortOrder: 4 },
  { name: "Graphic Design", icon: "brush", sortOrder: 5 },
  { name: "Backend Development", icon: "dns", sortOrder: 6 },
];

async function main() {
  // ── Roles ──
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name, description: role.description },
      create: { ...role },
    });
  }
  const roleByCode = Object.fromEntries(
    (await prisma.role.findMany()).map((r) => [r.code, r.id])
  );

  // ── Departments ──
  for (const name of DEPARTMENTS) {
    await prisma.department.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  const dept = Object.fromEntries(
    (await prisma.department.findMany()).map((d) => [d.name, d.id])
  );

  // ── Batches ──
  for (const b of BATCHES) {
    await prisma.batch.upsert({
      where: { code: b.code },
      update: { name: b.name },
      create: {
        code: b.code,
        name: b.name,
        departmentId: dept["Paid Training"],
      },
    });
  }

  // ── Initial super admin (from env, no hardcoded defaults) ──
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const adminPassword = (process.env.SEED_ADMIN_PASSWORD ?? "").trim();
  if (!adminEmail || !adminPassword) {
    throw new Error(
      "SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set in apps/api/.env before seeding."
    );
  }
  if (adminPassword.length < 8) {
    throw new Error("SEED_ADMIN_PASSWORD must be at least 8 characters.");
  }
  const adminName = process.env.SEED_ADMIN_NAME?.trim() || "Administrator";
  const adminHash = await argon2.hash(adminPassword, {
    type: argon2.argon2id,
  });

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      fullName: adminName,
      passwordHash: adminHash,
      accountType: AccountType.SUPER_ADMIN,
      status: AccountStatus.ACTIVE,
      departmentId: dept["Management"],
      activatedAt: new Date(),
    },
    create: {
      email: adminEmail,
      fullName: adminName,
      passwordHash: adminHash,
      accountType: AccountType.SUPER_ADMIN,
      status: AccountStatus.ACTIVE,
      designation: "Administrator",
      track: "Management",
      departmentId: dept["Management"],
      activatedAt: new Date(),
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: roleByCode.SUPER_ADMIN } },
    update: {},
    create: { userId: admin.id, roleId: roleByCode.SUPER_ADMIN },
  });

  // ── Office attendance defaults (editable later in the admin dashboard) ──
  const officeDefaults = {
    latitude: Number(process.env.OFFICE_LATITUDE ?? 29.3931779),
    longitude: Number(process.env.OFFICE_LONGITUDE ?? 71.6924333),
    radiusMeters: 50,
    timezone: process.env.OFFICE_TIMEZONE ?? "Asia/Karachi",
    studentStartTime: "09:00",
    studentEndTime: "14:00",
    staffStartTime: "08:00",
    staffEndTime: "17:00",
    internStartTime: "10:00",
    internEndTime: "18:00",
  };
  await prisma.officeConfig.upsert({
    where: { id: 1 },
    update: officeDefaults,
    create: { id: 1, ...officeDefaults },
  });

  // ── Course categories ──
  for (const cat of COURSE_CATEGORIES) {
    await prisma.courseCategory.upsert({
      where: { name: cat.name },
      update: { icon: cat.icon, sortOrder: cat.sortOrder },
      create: cat,
    });
  }

  console.log("Seed complete:", {
    admin: admin.email,
    roles: ROLES.length,
    departments: DEPARTMENTS.length,
    batches: BATCHES.length,
  });
  console.log("Next: sign in to the admin dashboard and create courses/users.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
