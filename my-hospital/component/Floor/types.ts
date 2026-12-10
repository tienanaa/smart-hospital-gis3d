import type * as THREE from "three";
import type { Database } from "@/lib/db/database.types";
import type { DbArc, DbNode, DbNodeSolid } from "@/lib/dijkstra";

export type Vertex = Database["public"]["Tables"]["udm_vertex"]["Row"];
export type Edge = Database["public"]["Tables"]["udm_edge"]["Row"];
export type Solid = Database["public"]["Tables"]["udm_solid"]["Row"];
export type Face = Database["public"]["Tables"]["udm_face"]["Row"];
export type GeometryData = {
  vertices: Vertex[];
  edges: Edge[];
  solids: Solid[];
  faces: Face[];
  nodes: DbNode[];
  nodeSolids: DbNodeSolid[];
  arcs: DbArc[];
  nodeDataWarnings?: string[];
};

export type FloorGroup = {
  level: number;
  group: THREE.Group;
};

export type FloorModel = {
  floors: FloorGroup[];
  rooms: Room[];
  skippedCount: number;
  /** Lớp vẽ tuyến đường tìm được */
  routeLayer: THREE.Group;
  /** Lớp vẽ voxel khói/nhiệt của kịch bản cháy */
  fireLayer: THREE.Group;
  /** Chi tiết hành lang (cửa, băng ghế, cầu thang), hiển thị khi chọn mức LOD 4 */
  lod4Layer: THREE.Group;
  lod4Warnings: string[];
  /** Lớp vỏ mặt ngoài bệnh viện (tự động ẩn khi xem từng tầng hoặc có cháy) */
  exteriorLayer?: THREE.Group;
};

export type Room = { solid: Solid; level: number | null; mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshStandardMaterial> | null };
