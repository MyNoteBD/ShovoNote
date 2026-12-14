"use client";

import AuthGate from "../../src/AuthGate";

export default function PersonalPage(){
  return <AuthGate initialTab="personal" />;
}
