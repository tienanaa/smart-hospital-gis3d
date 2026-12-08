import { connection } from "next/server";
import { getDoors, getStairs } from "@/lib/repositories/lod4.repository";

/**
 * GET /api/v1/lod4
 * Trả về danh sách cửa (udm_door) và cầu thang nối tầng (udm_stair) cho lớp LOD 4.
 */
export async function GET() {
  await connection();
  try {
    const [doors, stairs] = await Promise.all([getDoors(), getStairs()]);
    return Response.json({ doors, stairs });
  } catch (error) {
    console.error("Failed to load LOD4 data:", error);
    return Response.json(
      { error: "Không thể tải dữ liệu cửa và cầu thang (LOD 4)." },
      { status: 500 },
    );
  }
}
