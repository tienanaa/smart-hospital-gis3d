import type * as THREE from "three";
import type { Database } from "@/lib/db/database.types";
import type { DbArc, DbNode, DbNodeSolid } from "@/lib/dijkstra";

export type Vertex = Database["public"]["Tables"]["udm_vertex"]["Row"];
export type Edge = Database["public"]["Tables"]["udm_edge"]["Row"];
export type Solid = Database["public"]["Tables"]["udm_solid"]["Row"];
export type InforSolid = Database["public"]["Tables"]["infor_solid"]["Row"];
export type Face = Database["public"]["Tables"]["udm_face"]["Row"];
export type GeometryData = {
  vertices: Vertex[];
  edges: Edge[];
  solids: Solid[];
  inforSolids: InforSolid[];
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
  /** Hiển thị toàn bộ node và arc của mạng lưới. */
  networkLayer: THREE.Group;
  /** Chi tiết hành lang, chỉ hiển thị ở mức zoom gần nhất */
  lod4Layer: THREE.Group;
  lod4Warnings: string[];
};

export type Room = { solid: Solid; info: InforSolid | null; level: number | null; mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshStandardMaterial> | null };
