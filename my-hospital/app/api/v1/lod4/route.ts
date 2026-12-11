import { connection } from "next/server";
import { getBenches, getDoors, getStairs } from "@/lib/repositories/lod4.repository";

/**
 * GET /api/v1/lod4
 * Trả về danh sách cửa (udm_door), cầu thang nối tầng (udm_stair) và ghế chờ (udm_bench) cho lớp LOD 4.
 */
export async function GET() {
  await connection();
  try {
    const [doors, stairs, benches] = await Promise.all([getDoors(), getStairs(), getBenches()]);
    return Response.json({ doors, stairs, benches });
  } catch (error) {
    console.error("Failed to load LOD4 data:", error);
    return Response.json(
      { error: "Không thể tải dữ liệu nội thất LOD 4 (cửa, cầu thang, ghế chờ)." },
      { status: 500 },
    );
  }
}
