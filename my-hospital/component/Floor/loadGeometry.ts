import type { Vertex, Edge, Solid, Face, GeometryData } from "./types";
import type { DbArc, DbNode, DbNodeSolid } from "@/lib/dijkstra";

const pageSize = 100;

type Resource = "vertices" | "edges" | "solids" | "faces" | "nodes" | "arcs" | "node_solid";

type ApiResponse<T> = {
  data: T[];
  pagination: {
    totalPages: number;
  };
};

export async function fetchResource<T>(resource: Resource): Promise<T[]> {
  const firstResponse = await fetch(
    `/api/v1/${resource}?page=1&limit=${pageSize}`,
    { cache: "no-store" },
  );
  const firstPage = (await firstResponse.json()) as
    | ApiResponse<T>
    | { error?: string };

  if (!firstResponse.ok || !("data" in firstPage)) {
    throw new Error(
      "error" in firstPage && firstPage.error
        ? firstPage.error
        : `Không thể tải dữ liệu ${resource}.`,
    );
  }

  const rows = [...firstPage.data];
  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    const response = await fetch(
      `/api/v1/${resource}?page=${page}&limit=${pageSize}`,
      { cache: "no-store" },
    );
    const result = (await response.json()) as
      | ApiResponse<T>
      | { error?: string };

    if (!response.ok || !("data" in result)) {
      throw new Error(
        "error" in result && result.error
          ? result.error
          : `Không thể tải dữ liệu ${resource}, trang ${page}.`,
      );
    }

    rows.push(...result.data);
  }

  return rows;
}

export async function loadGeometry(): Promise<GeometryData> {
  const [vertices, edges, solids, faces] = await Promise.all([
    fetchResource<Vertex>("vertices"),
    fetchResource<Edge>("edges"),
    fetchResource<Solid>("solids"),
    fetchResource<Face>("faces"),
  ]);
  const [nodesResult, nodeSolidsResult, arcsResult] = await Promise.allSettled([
    fetchResource<DbNode>("nodes"),
    fetchResource<DbNodeSolid>("node_solid"),
    fetchResource<DbArc>("arcs"),
  ]);
  const nodeDataWarnings: string[] = [];
  if (nodesResult.status === "rejected") nodeDataWarnings.push("Không tải được node mạng.");
  if (nodeSolidsResult.status === "rejected") nodeDataWarnings.push("Không tải được liên kết node–phòng.");
  if (arcsResult.status === "rejected") nodeDataWarnings.push("Không tải được các đoạn mạng để kiểm tra lối đi.");
  return {
    vertices,
    edges,
    solids,
    faces,
    nodes: nodesResult.status === "fulfilled" ? nodesResult.value : [],
    nodeSolids: nodeSolidsResult.status === "fulfilled" ? nodeSolidsResult.value : [],
    arcs: arcsResult.status === "fulfilled" ? arcsResult.value : [],
    nodeDataWarnings,
  };
}
