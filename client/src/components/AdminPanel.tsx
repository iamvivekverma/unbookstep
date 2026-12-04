"use client";

import CourseStudio from "./studio/CourseStudio";

export default function AdminPanel({ adminEmail }: { adminEmail: string }) {
  return <CourseStudio mode="admin" userEmail={adminEmail} />;
}
