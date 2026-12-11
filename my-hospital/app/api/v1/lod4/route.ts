import { connection } from "next/server";
import { getBenches, getDoors, getStairs } from "@/lib/repositories/lod4.repository";

// Trả về danh sách cửa, cầu thang và ghế chờ (LOD 4).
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
