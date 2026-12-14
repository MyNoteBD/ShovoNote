import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.redirect(
    "https://github.com/MyNoteBD/ShovoNote/releases/latest/download/daybell.apk",
    302
  );
}
