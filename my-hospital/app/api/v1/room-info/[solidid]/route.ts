import { connection } from "next/server";
import { getSupabaseClient } from "@/lib/db/supabase";

export async function GET(
  _request: Request,
  context: { params: Promise<{ solidid: string }> },
) {
  await connection();
  const { solidid } = await context.params;

  try {
    const { data, error } = await getSupabaseClient()
      .from("infor_solid")
      .select("solidid, room_name, floor_level, room_type, description")
      .eq("solidid", solidid)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return Response.json(
        { error: "Không tìm thấy thông tin chi tiết của phòng." },
        { status: 404 },
      );
    }

    return Response.json({ data });
  } catch (error) {
    console.error(`Failed to load room information for "${solidid}":`, error);
    return Response.json(
      { error: "Không thể tải thông tin chi tiết của phòng." },
      { status: 500 },
    );
  }
}
