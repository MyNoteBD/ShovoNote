import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.redirect(
    "https://github.com/MyNoteBD/ShovoNote/releases/latest/download/app-release.apk",
    302
  );
}
