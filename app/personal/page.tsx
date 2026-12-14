"use client";

import PersonalWorkspace from "../../src/PersonalWorkspace";

// Personal Space is intentionally independent from the attendance workspace.
// Its data is stored in this browser's local storage and does not load attendance records.
export default function PersonalPage(){
  return <PersonalWorkspace userId="personal-local-user" organizationId="personal-workspace" />;
}
