import * as THREE from "three";
import type { Room } from "./types";

export type DbDoor = {
  doorid: string;
  solidid: string;
  nodeid: string | null;
  x: number;
  y: number;
  z: number;
  angle: number;
  width: number;
  height: number;
};

export type StairDirection = "x+" | "x-" | "y+" | "y-";

export type DbStair = {
  stairid: string;
  from_solidid: string;
  to_solidid: string;
  arcid: string | null;
  step_count: number;
  direction: StairDirection;
};

export type DbBench = {
  benchid: string;
  solidid: string | null;
  floor_level: number;
  x: number;
  y: number;
  z: number;
  angle: number;
  length: number;
  depth: number;
  compact: boolean;
};

export type Lod4DbData = {
  doors: DbDoor[];
  stairs: DbStair[];
  benches: DbBench[];
};

const defaultFloorHeight = 4;

const lod4DbConfig = {
  frameExtraWidth: 0.16,
  frameExtraHeight: 0.12,
  frameDepth: 0.14,
  leafDepth: 0.08,
  stairInset: 0.06,
  flightGap: 0.08,
  landingRatio: 0.3,
  maxLandingDepth: 0.55,
  benchSeatHeight: 0.46,
  benchSeatThickness: 0.12,
  benchBackThickness: 0.1,
  benchBackHeight: 0.48,
  benchBackOffsetZ: 0.28,
  benchLegSize: 0.08,
} as const;

type Lod4DbAssets = {
  unitBox: THREE.BoxGeometry;
  frameMaterial: THREE.MeshStandardMaterial;
  doorMaterial: THREE.MeshStandardMaterial;
  stepMaterial: THREE.MeshStandardMaterial;
  landingMaterial: THREE.MeshStandardMaterial;
  benchWood: THREE.MeshStandardMaterial;
  benchMetal: THREE.MeshStandardMaterial;
};

function createAssets(): Lod4DbAssets {
  return {
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    frameMaterial: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }),
    doorMaterial: new THREE.MeshStandardMaterial({ color: 0x9a6b45, roughness: 0.75 }),
    stepMaterial: new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }),
    landingMaterial: new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.75 }),
    benchWood: new THREE.MeshStandardMaterial({ color: 0x8b6245, roughness: 0.75 }),
    benchMetal: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 }),
  };
}

/** Tải dữ liệu cửa (udm_door), cầu thang (udm_stair) và băng ghế (udm_bench) từ API /api/v1/lod4. */
export async function loadLod4DbData(): Promise<Lod4DbData> {
  try {
    const response = await fetch("/api/v1/lod4", { cache: "no-store" });
    if (!response.ok) return { doors: [], stairs: [], benches: [] };
    const body = (await response.json()) as Partial<Lod4DbData>;
    return {
      doors: Array.isArray(body.doors) ? body.doors : [],
      stairs: Array.isArray(body.stairs) ? body.stairs : [],
      benches: Array.isArray(body.benches) ? body.benches : [],
    };
  } catch {
    return { doors: [], stairs: [], benches: [] };
  }
}

function addDbDoorMesh(layer: THREE.Group, door: DbDoor, level: number, assets: Lod4DbAssets) {
  const group = new THREE.Group();
  group.name = `db-door-${door.doorid}`;
  group.userData.level = level;
  group.position.set(door.x, door.y, door.z);
  group.rotation.z = door.angle;

  const frameW = door.width + lod4DbConfig.frameExtraWidth;
  const frameH = door.height + lod4DbConfig.frameExtraHeight;
  const frame = new THREE.Mesh(assets.unitBox, assets.frameMaterial);
  frame.scale.set(frameW, lod4DbConfig.frameDepth, frameH);
  frame.position.set(0, 0, frameH / 2);
  group.add(frame);

  const leaf = new THREE.Mesh(assets.unitBox, assets.doorMaterial);
  leaf.scale.set(door.width, lod4DbConfig.leafDepth, door.height);
  leaf.position.set(0, 0, door.height / 2);
  group.add(leaf);

  layer.add(group);
}

function addDbStairMesh(
  layer: THREE.Group,
  stair: DbStair,
  fromRoom: Room,
  toRoom: Room | undefined,
  assets: Lod4DbAssets,
) {
  if (!fromRoom.mesh) return;
  fromRoom.mesh.geometry.computeBoundingBox();
  const box = fromRoom.mesh.geometry.boundingBox;
  if (!box) return;

  const inset = lod4DbConfig.stairInset;
  const minX = box.min.x + inset;
  const maxX = box.max.x - inset;
  const minY = box.min.y + inset;
  const maxY = box.max.y - inset;
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX <= 0.2 || spanY <= 0.2) return;

  const baseZ = fromRoom.mesh.position.z;
  const targetZ = toRoom?.mesh ? toRoom.mesh.position.z : baseZ + defaultFloorHeight;
  const totalHeight = targetZ > baseZ ? targetZ - baseZ : defaultFloorHeight;
  const halfHeight = totalHeight / 2;
  const halfSteps = Math.max(2, Math.floor(stair.step_count / 2));
  const stepRise = halfHeight / halfSteps;
  const slabThickness = Math.max(0.16, stepRise * 1.15);

  const alongX = stair.direction === "x+" || stair.direction === "x-";
  const positive = stair.direction === "x+" || stair.direction === "y+";
  const minAlong = alongX ? minX : minY;
  const maxAlong = alongX ? maxX : maxY;
  const centerCross = alongX ? (minY + maxY) / 2 : (minX + maxX) / 2;
  const runLength = maxAlong - minAlong;
  const totalWidth = alongX ? spanY : spanX;

  const landingDepth = Math.min(lod4DbConfig.maxLandingDepth, runLength * lod4DbConfig.landingRatio);
  const flightLength = Math.max(0.4, runLength - landingDepth);
  const flightWidth = Math.max(0.3, (totalWidth - lod4DbConfig.flightGap) / 2);
  const stepTread = flightLength / halfSteps;
  const crossOffset = (flightWidth + lod4DbConfig.flightGap) / 2;

  const group = new THREE.Group();
  group.name = `db-stair-${stair.stairid}`;
  group.userData.level = fromRoom.level ?? Math.round(baseZ / defaultFloorHeight) + 1;

  const addBox = (
    alongPos: number,
    crossPos: number,
    zTop: number,
    alongSize: number,
    crossSize: number,
    thickness: number,
    material: THREE.MeshStandardMaterial,
  ) => {
    const mesh = new THREE.Mesh(assets.unitBox, material);
    mesh.scale.set(
      alongX ? alongSize : crossSize,
      alongX ? crossSize : alongSize,
      thickness,
    );
    mesh.position.set(
      alongX ? alongPos : crossPos,
      alongX ? crossPos : alongPos,
      zTop - thickness / 2,
    );
    group.add(mesh);
  };

  // Vế 1: đi từ mép hành lang tầng dưới vào phía trong lên chiếu nghỉ (nửa chiều cao tầng)
  for (let index = 0; index < halfSteps; index += 1) {
    const progress = (index + 0.5) / halfSteps;
    const along = positive
      ? minAlong + progress * flightLength
      : maxAlong - progress * flightLength;
    const zTop = baseZ + stepRise * (index + 1);
    const height = Math.min(slabThickness, zTop - baseZ);
    addBox(along, centerCross - crossOffset, zTop, stepTread, flightWidth, height, assets.stepMaterial);
  }

  // Chiếu nghỉ giữa tầng nằm sát phía tường ngoài
  const landingAlong = positive
    ? maxAlong - landingDepth / 2
    : minAlong + landingDepth / 2;
  addBox(
    landingAlong,
    centerCross,
    baseZ + halfHeight,
    landingDepth,
    totalWidth,
    slabThickness,
    assets.landingMaterial,
  );

  // Vế 2: quay ngược từ chiếu nghỉ đi lên tới đúng mép hành lang tầng trên
  for (let index = 0; index < halfSteps; index += 1) {
    const progress = (index + 0.5) / halfSteps;
    const along = positive
      ? (maxAlong - landingDepth) - progress * flightLength
      : (minAlong + landingDepth) + progress * flightLength;
    const zTop = baseZ + halfHeight + stepRise * (index + 1);
    addBox(along, centerCross + crossOffset, zTop, stepTread, flightWidth, slabThickness, assets.stepMaterial);
  }

  layer.add(group);
}

function addDbBenchMesh(layer: THREE.Group, bench: DbBench, level: number, assets: Lod4DbAssets) {
  const group = new THREE.Group();
  group.name = `db-bench-${bench.benchid}`;
  group.userData.level = level;
  group.userData.compact = bench.compact;
  group.position.set(bench.x, bench.y, bench.z);
  group.rotation.z = bench.angle;

  const seatHeight = lod4DbConfig.benchSeatHeight;
  const seat = new THREE.Mesh(assets.unitBox, assets.benchWood);
  seat.scale.set(bench.length, bench.depth, lod4DbConfig.benchSeatThickness);
  seat.position.z = seatHeight;
  group.add(seat);

  const back = new THREE.Mesh(assets.unitBox, assets.benchWood);
  back.scale.set(bench.length, lod4DbConfig.benchBackThickness, lod4DbConfig.benchBackHeight);
  back.position.set(
    0,
    bench.depth / 2 + lod4DbConfig.benchBackThickness / 2,
    seatHeight + lod4DbConfig.benchBackOffsetZ,
  );
  group.add(back);

  const legCount = Math.max(2, Math.ceil(bench.length / 1.5) + 1);
  for (let index = 0; index < legCount; index += 1) {
    const along = (index / (legCount - 1) - 0.5) * bench.length * 0.9;
    const leg = new THREE.Mesh(assets.unitBox, assets.benchMetal);
    leg.scale.set(lod4DbConfig.benchLegSize, lod4DbConfig.benchLegSize, seatHeight);
    leg.position.set(along, 0, seatHeight / 2);
    group.add(leg);
  }

  layer.add(group);
}

/**
 * Gắn cửa (udm_door), cầu thang (udm_stair) và băng ghế (udm_bench) từ Supabase vào lod4Layer có sẵn.
 * Nếu DB đã có dữ liệu cửa, tự thay thế các cửa tính tay cũ (room-door-*) để không bị trùng.
 */
export function applyLod4DbLayer(layer: THREE.Group, data: Lod4DbData, rooms: Room[]) {
  const removePrefixes = ["db-door-", "db-stair-", "db-bench-", "corridor-bench", "compact-corridor-bench"];
  if (data.doors.length > 0) removePrefixes.push("room-door-");

  for (const child of [...layer.children]) {
    if (removePrefixes.some((prefix) => child.name.startsWith(prefix))) {
      layer.remove(child);
    }
  }

  if (!data.doors.length && !data.stairs.length && !data.benches.length) return;

  const roomById = new Map(rooms.map((room) => [room.solid.solidid, room]));
  const assets = createAssets();

  for (const door of data.doors) {
    const room = roomById.get(door.solidid);
    if (room?.solid.spacetype.toLowerCase() === "staircase") continue;
    const level = room?.level ?? Math.round(door.z / defaultFloorHeight) + 1;
    addDbDoorMesh(layer, door, level, assets);
  }

  for (const stair of data.stairs) {
    const fromRoom = roomById.get(stair.from_solidid);
    if (!fromRoom) continue;
    addDbStairMesh(layer, stair, fromRoom, roomById.get(stair.to_solidid), assets);
  }

  for (const bench of data.benches) {
    const room = bench.solidid ? roomById.get(bench.solidid) : undefined;
    const level = Number.isFinite(bench.floor_level)
      ? bench.floor_level
      : room?.level ?? Math.round(bench.z / defaultFloorHeight) + 1;
    addDbBenchMesh(layer, bench, level, assets);
  }
}
