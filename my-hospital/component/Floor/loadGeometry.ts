import type { Vertex, Edge, Solid, Face, GeometryData } from "./types";
import type { DbArc, DbNode, DbNodeSolid } from "@/lib/dijkstra";

const pageSize = 1000;

type Resource = "vertices" | "edges" | "solids" | "infor_solid" | "faces" | "nodes" | "arcs" | "node_solid";

type ApiResponse<T> = {
  data: T[];
  pagination: { totalPages: number };
};

let geometryRequest: Promise<GeometryData> | null = null;
let geometryCacheUntil = 0;
let refreshToken = "";

/** Xóa cache để nút thử lại tải dữ liệu mới từ API. */
export function invalidateGeometryCache() {
  geometryRequest = null;
  geometryCacheUntil = 0;
  refreshToken = Date.now().toString(36);
}

function resourceUrl(resource: Resource, page: number) {
  const refresh = refreshToken ? `&refresh=${refreshToken}` : "";
  return `/api/v1/${resource}?page=${page}&limit=${pageSize}${refresh}`;
}

export async function fetchResource<T>(resource: Resource): Promise<T[]> {
  const firstResponse = await fetch(
    resourceUrl(resource, 1),
  );
  const firstPage = (await firstResponse.json()) as ApiResponse<T> | { error?: string };
  if (!firstResponse.ok || !("data" in firstPage)) {
    throw new Error(
      "error" in firstPage && firstPage.error
        ? firstPage.error
        : `Không thể tải dữ liệu ${resource}.`,
    );
  }

  // Trang đầu trả về tổng số trang; tải các trang còn lại đồng thời để giảm tổng thời gian chờ.
  const pages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pagination.totalPages - 1) }, async (_, index) => {
      const page = index + 2;
      const response = await fetch(
        resourceUrl(resource, page),
      );
      const result = (await response.json()) as ApiResponse<T> | { error?: string };
      if (!response.ok || !("data" in result)) {
        throw new Error(
          "error" in result && result.error
            ? result.error
            : `Không thể tải dữ liệu ${resource}, trang ${page}.`,
        );
      }
      return result.data;
    }),
  );
  return [...firstPage.data, ...pages.flat()];
}

/** Chia sẻ request và kết quả trong phiên để tránh tải trùng khi component mount lại. */
export function loadGeometry(): Promise<GeometryData> {
  if (geometryRequest && geometryCacheUntil > 0 && geometryCacheUntil <= Date.now()) {
    geometryRequest = null;
  }
  if (!geometryRequest) {
    geometryCacheUntil = 0;
    geometryRequest = loadGeometryUncached().then((data) => {
      geometryCacheUntil = Date.now() + 60_000;
      return data;
    }).catch((error: unknown) => {
      geometryRequest = null;
      geometryCacheUntil = 0;
      throw error;
    });
  }
  return geometryRequest;
}

async function loadGeometryUncached(): Promise<GeometryData> {
  const [geometry, network] = await Promise.all([
    Promise.all([
      fetchResource<Vertex>("vertices"),
      fetchResource<Edge>("edges"),
      fetchResource<Solid>("solids"),
      fetchResource<GeometryData["inforSolids"][number]>("infor_solid"),
      fetchResource<Face>("faces"),
    ]),
    Promise.allSettled([
      fetchResource<DbNode>("nodes"),
      fetchResource<DbNodeSolid>("node_solid"),
      fetchResource<DbArc>("arcs"),
    ]),
  ]);
  const [vertices, edges, solids, inforSolids, faces] = geometry;
  const [nodesResult, nodeSolidsResult, arcsResult] = network;
  const nodeDataWarnings: string[] = [];
  if (nodesResult.status === "rejected") nodeDataWarnings.push("Không tải được node mạng.");
  if (nodeSolidsResult.status === "rejected") nodeDataWarnings.push("Không tải được liên kết node–phòng.");
  if (arcsResult.status === "rejected") nodeDataWarnings.push("Không tải được các đoạn mạng để kiểm tra lối đi.");
  return {
    vertices,
    edges,
    solids,
    inforSolids,
    faces,
    nodes: nodesResult.status === "fulfilled" ? nodesResult.value : [],
    nodeSolids: nodeSolidsResult.status === "fulfilled" ? nodeSolidsResult.value : [],
    arcs: arcsResult.status === "fulfilled" ? arcsResult.value : [],
    nodeDataWarnings,
  };
}
