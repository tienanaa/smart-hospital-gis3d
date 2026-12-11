/**
 * Integration test (đọc dữ liệu thật từ Supabase qua .env):
 * Kiểm tra chi tiết từng liên kết trong `node_solid`, chỉ rõ phòng nào sai
 * (lệch tầng hoặc nằm quá xa) và gợi ý phòng gần nhất + câu SQL để sửa.
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, test } from "vitest";
import type { Database } from "@/lib/db/database.types";
import type { DbNode, DbNodeSolid } from "@/lib/dijkstra";

if (existsSync(".env")) process.loadEnvFile(".env");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

type TableName = keyof Database["public"]["Tables"];
type Solid = Database["public"]["Tables"]["udm_solid"]["Row"];
type Face = Database["public"]["Tables"]["udm_face"]["Row"];
type Edge = Database["public"]["Tables"]["udm_edge"]["Row"];
type Vertex = Database["public"]["Tables"]["udm_vertex"]["Row"];

const FLOOR_HEIGHT = 4;
const MAX_NODE_TO_SOLID_DISTANCE = 2.5;

async function loadTable<T>(table: TableName): Promise<T[]> {
  const supabase = createClient<Database>(
    supabaseUrl!.replace(/\/rest\/v1\/?$/, ""),
    supabaseKey!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const rows: T[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Không đọc được bảng ${table}: ${error.message}`);
    rows.push(...(data as T[]));
    if (data.length < pageSize) return rows;
  }
}

function solidName({ solidid, metadata }: Solid) {
  return metadata &&
    typeof metadata === "object" &&
    !Array.isArray(metadata) &&
    typeof metadata.name === "string" &&
    metadata.name.trim()
    ? metadata.name.trim()
    : solidid;
}

type Box2D = { minX: number; maxX: number; minY: number; maxY: number };

function buildSolidBounds2D(
  solids: Solid[],
  faces: Face[],
  edges: Edge[],
  vertices: Vertex[],
) {
  const vertexById = new Map(vertices.map((v) => [v.vertexid, v]));
  const edgeById = new Map(edges.map((e) => [e.edgeid, e]));
  const facesBySolid = new Map<string, Face[]>();

  for (const f of faces) {
    facesBySolid.set(f.solidid, [...(facesBySolid.get(f.solidid) ?? []), f]);
  }

  const boundsBySolid = new Map<string, Box2D>();

  for (const solid of solids) {
    const solidFaces = facesBySolid.get(solid.solidid) ?? [];
    const pts: Vertex[] = [];

    for (const face of solidFaces) {
      if (!Array.isArray(face.edge_list)) continue;
      for (const edgeId of face.edge_list) {
        if (typeof edgeId !== "string") continue;
        const edge = edgeById.get(edgeId);
        if (!edge) continue;
        const v1 = vertexById.get(edge.start_vertex);
        const v2 = vertexById.get(edge.end_vertex);
        if (v1) pts.push(v1);
        if (v2) pts.push(v2);
      }
    }

    if (pts.length > 0) {
      boundsBySolid.set(solid.solidid, {
        minX: Math.min(...pts.map((p) => p.x)),
        maxX: Math.max(...pts.map((p) => p.x)),
        minY: Math.min(...pts.map((p) => p.y)),
        maxY: Math.max(...pts.map((p) => p.y)),
      });
    }
  }

  return boundsBySolid;
}

function distanceToBox2D(x: number, y: number, box: Box2D) {
  const dx = Math.max(box.minX - x, 0, x - box.maxX);
  const dy = Math.max(box.minY - y, 0, y - box.maxY);
  return Math.hypot(dx, dy);
}

/** Tìm phòng gần nhất cùng tầng với node để gợi ý sửa */
function findNearestSolid(
  node: DbNode,
  solids: Solid[],
  boundsBySolid: Map<string, Box2D>,
) {
  const nodeLevel = Math.round(node.z / FLOOR_HEIGHT) + 1;
  let best: { solid: Solid; dist: number } | null = null;
  for (const s of solids) {
    if (s.floor_level !== nodeLevel) continue;
    const box = boundsBySolid.get(s.solidid);
    if (!box) continue;
    const dist = distanceToBox2D(node.x, node.y, box);
    if (!best || dist < best.dist) best = { solid: s, dist };
  }
  return best;
}

const realData = supabaseUrl && supabaseKey
  ? await Promise.all([
    loadTable<DbNode>("node"),
    loadTable<DbNodeSolid>("node_solid"),
    loadTable<Solid>("udm_solid"),
    loadTable<Face>("udm_face"),
    loadTable<Edge>("udm_edge"),
    loadTable<Vertex>("udm_vertex"),
  ])
  : null;

const [nodes, nodeSolids, solids, faces, edges, vertices] =
  realData ?? [[], [], [], [], [], []];

const nodeById = new Map(nodes.map((n) => [n.nodeid, n]));
const solidById = new Map(solids.map((s) => [s.solidid, s]));
const boundsBySolid = buildSolidBounds2D(solids, faces, edges, vertices);

describe.skipIf(!realData)("Kiểm tra chi tiết từng liên kết node_solid (Supabase)", () => {
  test.each(
    nodeSolids.map((ns) => {
      const solid = solidById.get(ns.solidid);
      const label = solid
        ? `${solidName(solid)} [${ns.solidid}, tầng ${solid.floor_level}]`
        : `[${ns.solidid} - KHÔNG TỒN TẠI]`;
      return { nodeid: ns.nodeid, solidid: ns.solidid, label };
    }),
  )("liên kết $nodeid -> $label hợp lệ", ({ nodeid, solidid }) => {
    const node = nodeById.get(nodeid);
    const solid = solidById.get(solidid);

    expect(node, `nodeid '${nodeid}' không tồn tại trong bảng node`).toBeDefined();
    expect(solid, `solidid '${solidid}' không tồn tại trong bảng udm_solid`).toBeDefined();
    if (!node || !solid) return;

    const nodeLevel = Math.round(node.z / FLOOR_HEIGHT) + 1;
    const nearest = findNearestSolid(node, solids, boundsBySolid);
    const suggestion = nearest
      ? `\n  -> Gợi ý phòng gần nhất cùng tầng: ${solidName(nearest.solid)} [${nearest.solid.solidid}] (cách ${nearest.dist.toFixed(2)} m)` +
        `\n  -> SQL xóa liên kết sai: DELETE FROM node_solid WHERE nodeid = '${nodeid}' AND solidid = '${solidid}';`
      : "";

    expect(
      nodeLevel,
      `LỆCH TẦNG: node '${nodeid}' ở tầng ${nodeLevel} (z=${node.z}) nhưng gắn vào phòng ${solidName(solid)} [${solidid}] ở tầng ${solid.floor_level}.${suggestion}`,
    ).toBe(solid.floor_level);

    const box = boundsBySolid.get(solidid);
    if (box) {
      const dist = distanceToBox2D(node.x, node.y, box);
      expect(
        dist,
        `QUÁ XA PHÒNG: node '${nodeid}' (${node.x}, ${node.y}, z=${node.z}) cách phòng ${solidName(solid)} [${solidid}] tới ${dist.toFixed(2)} m (ngưỡng <= ${MAX_NODE_TO_SOLID_DISTANCE} m).${suggestion}`,
      ).toBeLessThanOrEqual(MAX_NODE_TO_SOLID_DISTANCE);
    }
  });

  test("mọi phòng trong udm_solid đều có ít nhất một nút trong node_solid", () => {
    const linkedSolids = new Set(nodeSolids.map((ns) => ns.solidid));
    const unlinked = solids
      .filter((s) => !linkedSolids.has(s.solidid))
      .map((s) => `${solidName(s)} [${s.solidid}, tầng ${s.floor_level}]`);
    expect(unlinked, "Các phòng chưa được gắn nút trong node_solid").toEqual([]);
  });
});