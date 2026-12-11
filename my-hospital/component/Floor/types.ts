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
  routeLayer: THREE.Group;
  fireLayer: THREE.Group;
  lod4Layer: THREE.Group;
  lod4Warnings: string[];
  exteriorLayer?: THREE.Group;
};

export type Room = { solid: Solid; level: number | null; mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshStandardMaterial> | null };
