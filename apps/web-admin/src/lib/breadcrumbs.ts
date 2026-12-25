export type Crumb = { label: string; href?: string };

const SEGMENT_LABELS: Record<string, string> = {
  users: "Users",
  students: "Students",
  interns: "Interns",
  staff: "Teachers",
  fees: "Student Fees",
  leave: "Leave",
  attendance: "Attendance",
  courses: "Courses",
  batches: "Batches",
  requests: "Enrollments",
  new: "Add Course",
  quizzes: "Quizzes",
  certificates: "Certificates",
  ai: "4VISION Assistant",
  inbox: "Chat Inbox",
  feedback: "Feedback",
  system: "Settings",
  tasks: "Tasks",
};

/** Builds breadcrumb crumbs for the admin dashboard from the current pathname. */
export function breadcrumbsForPath(pathname: string): Crumb[] {
  const path = (pathname.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  if (path === "/") return [{ label: "Dashboard" }];

  const segs = path.split("/").filter(Boolean);
  const crumbs: Crumb[] = [{ label: "Dashboard", href: "/" }];
  let acc = "";

  segs.forEach((seg, i) => {
    acc += `/${seg}`;
    const prev = segs[i - 1];
    const isLast = i === segs.length - 1;
    const known = SEGMENT_LABELS[seg];
    const isDynamic = Boolean(prev) && (prev === "users" || prev === "courses") && !known;

    let label = known;
    if (!label) {
      if (prev === "users") label = "Profile";
      else if (prev === "courses") label = "Edit Course";
      else label = decodeURIComponent(seg);
    }

    crumbs.push({
      label,
      href: !isLast && !isDynamic ? acc : undefined,
    });
  });

  return crumbs;
}
