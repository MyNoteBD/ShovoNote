import { NextResponse } from "next/server";

const APK_URL = "https://jvkkksiqihoddvheysak.supabase.co/storage/v1/object/public/daybell/daybell.apk";

export function GET() {
  return NextResponse.redirect(APK_URL, 302);
}
