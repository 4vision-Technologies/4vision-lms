/** Top-bar + page titles mapped from pathname (FastRide-style shell). */
export function pageTitleForPath(pathname: string): {
  title: string;
  description?: string;
} {
  const path = pathname.split("?")[0] || "/";

  if (path === "/") {
    return {
      title: "Admin Overview",
      description: "Live snapshot of people, fees, and activity",
    };
  }
  if (path.startsWith("/users/") && path !== "/users") {
    return { title: "User Profile", description: "Account details, fees, and activity" };
  }
  if (path.startsWith("/users")) {
    return {
      title: "Users",
      description: "Live user directory with admin-side filters",
    };
  }
  if (path.startsWith("/students")) {
    return { title: "Students", description: "Enrolled learners and batches" };
  }
  if (path.startsWith("/interns")) {
    return { title: "Interns", description: "Internship roster and tracks" };
  }
  if (path.startsWith("/staff")) {
    return { title: "Teachers", description: "Instructors and mentors" };
  }
  if (path.startsWith("/fees")) {
    return { title: "Student Fees", description: "Dues, screenshots, and reviews" };
  }
  if (path.startsWith("/leave")) {
    return {
      title: "Leave Management",
      description: "Student leave requests, approvals, and balances",
    };
  }
  if (path.startsWith("/attendance")) {
    return { title: "Attendance", description: "Office check-ins and status" };
  }
  if (path.startsWith("/courses/requests")) {
    return { title: "Enrollments", description: "Pending course requests" };
  }
  if (path.startsWith("/batches")) {
    return {
      title: "Batches",
      description: "Batch codes and names used across students and courses",
    };
  }
  if (path.startsWith("/courses/new")) {
    return { title: "Add Course", description: "Create a new course tile" };
  }
  if (path.startsWith("/courses/") && path !== "/courses") {
    return { title: "Edit Course", description: "Fees, cover, modules and lectures" };
  }
  if (path.startsWith("/courses")) {
    return { title: "Courses", description: "Catalog, batches, and content" };
  }
  if (path.startsWith("/quizzes")) {
    return { title: "Quizzes", description: "Assessments and attempts" };
  }
  if (path.startsWith("/certificates")) {
    return { title: "Certificates", description: "Issued certificates" };
  }
  if (path.startsWith("/ai")) {
    return { title: "4VISION Assistant", description: "Assistant tips and usage" };
  }
  if (path.startsWith("/inbox")) {
    return { title: "Chat Inbox", description: "Support conversations" };
  }
  if (path.startsWith("/feedback")) {
    return { title: "Feedback", description: "Reports, complains, surveys" };
  }
  if (path.startsWith("/system")) {
    return {
      title: "Settings",
      description: "Manage system preferences and office rules",
    };
  }
  return { title: "Admin Overview" };
}
