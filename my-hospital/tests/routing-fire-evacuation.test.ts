/**
 * Integration test (đọc dữ liệu thật từ Supabase qua .env):
 * Kiểm chứng tìm đường thoát hiểm (findExitRoute) từ TẤT CẢ các phòng:
 *  1. S1 (Bình thường): 100% phòng đều tìm được lối thoát hiểm.
 *  2. S2 (Cháy hành lang chính) & S3 (Cháy cầu thang A):
 *     - Nhóm nút/phòng nằm ngay lửa (mọi cung nối ra đều bị Voxel đỏ chặn):
 *       bắt buộc bị chặn (ok = false), không được phép lọt đường đi.
 *     - Nhóm nút/phòng không nằm ngay lửa (còn cung nối ra an toàn):
 *       100% tìm được đường thoát hiểm (ok = true), không dùng thang máy,
 *       không đi xuyên vùng cháy bị chặn và gắn đúng cờ cảnh báo khói/nhiệt.
 *  3. S4 (Bị bao vây hoàn toàn): 100% các phòng đều bị chặn (ok = false).
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, test } from "vitest";
import type { Database } from "@/lib/db/database.types";
import {
  evaluateArcSafety,
  type DbArc,
  type DbNode,
  type DbNodeSolid,
  type DbVoxelGridConfig,
  type DbVoxelState,
} from "@/lib/dijkstra";
import {
  buildRoutingGraph,
  findExitRoute,
  type FireContext,
  type RoomLabel,
  type RouteResult,
  type RoutingGraph,
} from "@/component/Floor/routing";

if (existsSync(".env")) process.loadEnvFile(".env");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

type TableName = keyof Database["public"]["Tables"];
type Solid = Database["public"]["Tables"]["udm_solid"]["Row"];

function makeSupabase() {
  return createClient<Database>(
    supabaseUrl!.replace(/\/rest\/v1\/?$/, ""),
    supabaseKey!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function loadTable<T>(table: TableName): Promise<T[]> {
  const supabase = makeSupabase();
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

async function loadScenarioVoxels(
  scenarioId: string,
  timeStep: number,
  config: DbVoxelGridConfig,
): Promise<DbVoxelState[]> {
  const supabase = makeSupabase();
  const rows: DbVoxelState[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("voxel_state")
      .select("scenarioid, time_step, i_idx, j_idx, k_idx, smoke_density, temperature")
      .eq("scenarioid", scenarioId)
      .eq("time_step", timeStep)
      .or(`smoke_density.gte.${config.smoke_penalty},temperature.gte.${config.temp_penalty}`)
      .range(from, from + pageSize - 1);
    if (error) {
      throw new Error(`Không đọc được voxel_state (${scenarioId}, step ${timeStep}): ${error.message}`);
    }
    rows.push(...(data as DbVoxelState[]));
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

function isElevatorNode(
  nodeId: string,
  graph: RoutingGraph,
  labels: Map<string, RoomLabel>,
): boolean {
  const solidId = graph.roomOfNode.get(nodeId);
  return solidId !== undefined && labels.get(solidId)?.spacetype?.toLowerCase() === "elevator";
}

function usesElevatorShaft(
  result: RouteResult,
  graph: RoutingGraph,
  labels: Map<string, RoomLabel>,
): boolean {
  if (!result.ok) return false;
  return result.steps.some((step) => {
    if (step.kind !== "up" && step.kind !== "down") return false;
    return isElevatorNode(step.nodeId, graph, labels);
  });
}

function buildVoxelMap(voxels: DbVoxelState[]) {
  return new Map(voxels.map((v) => [`${v.i_idx}_${v.j_idx}_${v.k_idx}`, v]));
}

/**
 * Kiểm tra một nút có đang nằm ngay vùng lửa bị chặn (hoặc toàn bộ cung nối ra
 * khỏi nút đó đều bị lửa chặn, bỏ qua trục thang máy) hay không.
 */
function isNodeTrappedAtFire(
  nodeId: string,
  graph: RoutingGraph,
  labels: Map<string, RoomLabel>,
  voxelMap: Map<string, DbVoxelState>,
  config: DbVoxelGridConfig,
): boolean {
  const node = graph.nodeById.get(nodeId);
  if (!node) return true;

  const incidentArcs = graph.arcs.filter((arc) => {
    if (arc.is_blocked) return false;
    if (arc.from_node !== nodeId && arc.to_node !== nodeId) return false;
    // Bỏ qua cung trục thang máy khi có cháy
    if (isElevatorNode(arc.from_node, graph, labels) && isElevatorNode(arc.to_node, graph, labels)) {
      return false;
    }
    return true;
  });

  if (incidentArcs.length === 0) return true;

  return incidentArcs.every((arc) => {
    const from = graph.nodeById.get(arc.from_node);
    const to = graph.nodeById.get(arc.to_node);
    if (!from || !to) return true;
    return evaluateArcSafety(from, to, voxelMap, config).blocked;
  });
}

/**
 * Một phòng được xem là "nằm ngay lửa / nên bị cô lập" nếu TẤT CẢ các nút cửa
 * của phòng đó đều bị lửa chặn hoàn toàn.
 */
function isRoomTrappedAtFire(
  solidId: string,
  graph: RoutingGraph,
  labels: Map<string, RoomLabel>,
  voxelMap: Map<string, DbVoxelState>,
  config: DbVoxelGridConfig,
): boolean {
  const roomNodes = graph.nodesOfRoom.get(solidId) ?? [];
  if (roomNodes.length === 0) return true;
  return roomNodes.every((nodeId) =>
    isNodeTrappedAtFire(nodeId, graph, labels, voxelMap, config),
  );
}

/**
 * Kiểm chứng tuyến thoát hiểm không đi xuyên vùng cháy bị chặn (blocked === false)
 * và gắn đúng cờ cảnh báo (hazards + step.hazard) nếu đi qua vùng khói/nhiệt.
 */
function assertRouteAvoidsBlockedFire(
  result: RouteResult,
  voxelMap: Map<string, DbVoxelState>,
  config: DbVoxelGridConfig,
) {
  expect(result.ok).toBe(true);
  if (!result.ok) return;

  let hasWarningSegment = false;

  for (let i = 0; i < result.points.length - 1; i += 1) {
    const a = result.points[i];
    const b = result.points[i + 1];
    const safety = evaluateArcSafety(
      { nodeid: "", x: a.x, y: a.y, z: a.z, is_emergency_exit: false },
      { nodeid: "", x: b.x, y: b.y, z: b.z, is_emergency_exit: false },
      voxelMap,
      config,
    );

    expect(
      safety.blocked,
      `Đoạn tuyến (${a.x},${a.y},${a.z}) -> (${b.x},${b.y},${b.z}) đi xuyên qua vùng đám cháy bị chặn!`,
    ).toBe(false);

    const isWarning = safety.multiplier > 1;
    expect(result.hazards[i]).toBe(isWarning);
    if (isWarning) hasWarningSegment = true;
  }

  if (hasWarningSegment) {
    expect(
      result.steps.some((step) => step.hazard === true),
      "Tuyến đi qua vùng khói/nhiệt cảnh báo nhưng chỉ dẫn không gắn cờ hazard!",
    ).toBe(true);
  }
}

const TEST_TIME_STEP = 5;

const realData = supabaseUrl && supabaseKey
  ? await (async () => {
    const [nodes, arcs, nodeSolids, solids, configs] = await Promise.all([
      loadTable<DbNode>("node"),
      loadTable<DbArc>("arc"),
      loadTable<DbNodeSolid>("node_solid"),
      loadTable<Solid>("udm_solid"),
      loadTable<DbVoxelGridConfig>("voxel_grid_config"),
    ]);
    const config = configs.find((c) => c.configid === "MAIN_BUILDING") ?? configs[0] ?? null;
    const [voxelsS2, voxelsS3, voxelsS4] = config
      ? await Promise.all([
        loadScenarioVoxels("S2", TEST_TIME_STEP, config),
        loadScenarioVoxels("S3", TEST_TIME_STEP, config),
        loadScenarioVoxels("S4", 8, config),
      ])
      : [[], [], []];
    return { nodes, arcs, nodeSolids, solids, config, voxelsS2, voxelsS3, voxelsS4 };
  })()
  : null;

const [nodes, arcs, nodeSolids, solids] = realData
  ? [realData.nodes, realData.arcs, realData.nodeSolids, realData.solids]
  : [[], [], [], []];

const graph = buildRoutingGraph(nodes, arcs, nodeSolids);
const labels = new Map<string, RoomLabel>(
  solids.map((s) => [
    s.solidid,
    { name: solidName(s), level: s.floor_level, spacetype: s.spacetype },
  ]),
);

const describeRoom = (s: Solid) =>
  `${solidName(s)} [${s.solidid}, tầng ${s.floor_level}]`;

// Toàn bộ phòng/khu vực có gắn node (loại trừ thang máy vì bị khóa khi cháy)
const evacuableRooms = solids
  .filter(
    (s) =>
      graph.nodesOfRoom.has(s.solidid) &&
      s.spacetype.toLowerCase() !== "elevator",
  )
  .sort((a, b) => a.floor_level - b.floor_level || a.solidid.localeCompare(b.solidid));

function describeFireScenarioTests(
  title: string,
  scenarioId: string,
  voxels: DbVoxelState[],
) {
  describe(title, () => {
    const config = realData?.config ?? null;
    const fire: FireContext = config ? { scenarioName: scenarioId, config, voxels } : null;
    const voxelMap = buildVoxelMap(voxels);

    const trappedRooms = config
      ? evacuableRooms.filter((s) => isRoomTrappedAtFire(s.solidid, graph, labels, voxelMap, config))
      : [];
    const safeRooms = config
      ? evacuableRooms.filter((s) => !isRoomTrappedAtFire(s.solidid, graph, labels, voxelMap, config))
      : [];

    test(`có dữ liệu Voxel cháy cho kịch bản ${scenarioId}`, () => {
      expect(voxels.length).toBeGreaterThan(0);
    });

    if (trappedRooms.length > 0) {
      describe("Nhóm nút/phòng nằm ngay lửa (phải bị chặn)", () => {
        test.each(
          trappedRooms.map((s) => ({ id: s.solidid, room: describeRoom(s) })),
        )("chặn đúng $room vì toàn bộ lối ra đang nằm trong vùng lửa", ({ id }) => {
          const result = findExitRoute(graph, labels, id, fire);
          expect(
            result.ok,
            `${id} nằm ngay lửa nhưng thuật toán vẫn trả về có đường thoát!`,
          ).toBe(false);
        });
      });
    }

    describe("Nhóm nút/phòng không nằm ngay lửa (phải tìm được đường thoát an toàn)", () => {
      test.each(
        safeRooms.map((s) => ({ id: s.solidid, room: describeRoom(s) })),
      )("thoát hiểm an toàn từ $room (không dùng thang máy, không đi xuyên lửa)", ({ id }) => {
        const result = findExitRoute(graph, labels, id, fire);
        expect(
          result.ok,
          result.ok ? "" : `Phòng không ngay lửa nhưng bị cô lập ở ${scenarioId}: ${result.message}`,
        ).toBe(true);
        expect(usesElevatorShaft(result, graph, labels)).toBe(false);
        assertRouteAvoidsBlockedFire(result, voxelMap, config!);
      });
    });
  });
}

describe.skipIf(!realData)("Kiểm chứng thoát hiểm từ tất cả các phòng (Supabase)", () => {
  test("CSDL có nút thoát hiểm (is_emergency_exit = true) và cấu hình lưới Voxel", () => {
    const exits = nodes.filter((n) => n.is_emergency_exit);
    expect(exits.length).toBeGreaterThan(0);
    expect(realData!.config).not.toBeNull();
  });

  // 1. KỊCH BẢN S1 – BÌNH THƯỜNG
  describe("S1 – Bình thường: 100% phòng đều tìm được lối thoát hiểm", () => {
    test.each(
      evacuableRooms.map((s) => ({ id: s.solidid, room: describeRoom(s) })),
    )("có đường thoát từ $room", ({ id }) => {
      const result = findExitRoute(graph, labels, id, null);
      expect(result.ok, result.ok ? "" : result.message).toBe(true);
    });
  });

  // 2. KỊCH BẢN S2 – CHÁY HÀNH LANG CHÍNH
  describeFireScenarioTests(
    `S2 – Cháy hành lang chính (bước ${TEST_TIME_STEP})`,
    "S2",
    realData?.voxelsS2 ?? [],
  );

  // 3. KỊCH BẢN S3 – CHÁY CẦU THANG A
  describeFireScenarioTests(
    `S3 – Cháy cầu thang A (bước ${TEST_TIME_STEP})`,
    "S3",
    realData?.voxelsS3 ?? [],
  );

  // 4. KỊCH BẢN S4 – BỊ BAO VÂY HOÀN TOÀN
  describe("S4 – Bị bao vây hoàn toàn (bước 8): chặn toàn bộ lối thoát", () => {
    const fireS4: FireContext = realData?.config
      ? { scenarioName: "S4", config: realData.config, voxels: realData.voxelsS4 }
      : null;

    test("có dữ liệu Voxel cháy bao vây cho kịch bản S4", () => {
      expect(realData!.voxelsS4.length).toBeGreaterThan(0);
    });

    test.each(
      evacuableRooms.map((s) => ({ id: s.solidid, room: describeRoom(s) })),
    )("bị chặn hoàn toàn khi thoát hiểm từ $room", ({ id }) => {
      const result = findExitRoute(graph, labels, id, fireS4);
      expect(
        result.ok,
        `${id} vẫn tìm được đường thoát dù kịch bản S4 đã bao vây toàn bộ lối ra!`,
      ).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain("Không có đường thoát an toàn");
      }
    });
  });
});