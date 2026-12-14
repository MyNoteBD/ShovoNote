"use client";

import AuthGate from "../../src/AuthGate";

// Personal Space is intentionally independent from the attendance workspace.
// Its data is stored in this browser's local storage and does not load attendance records.
export default function PersonalPage(){
  return <AuthGate personalOnly />;
}
