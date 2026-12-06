import * as THREE from "three";
import type { Json } from "@/lib/db/database.types";
import type { Vertex, Edge, Solid, Face, GeometryData, FloorModel, Room } from "./types";
import { makeRoomLabel } from "./roomLabel";
import { roomName } from "./RoomDetails";
import { computeLod4Layout, lod4Config, type Lod4Bench, type Lod4Door, type Lod4Footprint } from "./lod4Layout";

const roomHeight = 3;
const spaceColors: Record<string, number> = {
  consultationroom: 0x60a5fa,
  inpatientward: 0xe74c3c,
  operatingroom: 0x3498db,
  recoveryroom: 0x9b59b6,
  dutyroom: 0xf1c40f,
  elevator: 0x1abc9c,
  restroom: 0x95a5a6,
  staircase: 0xe67e22,
  emergencyroom: 0xe74c3c,
  pharmacy: 0x2ecc71,
  reception: 0x3498db,
  cafeteria: 0xf1c40f,
  department: 0x9b59b6,
  servicearea: 0x16a085,
};

const namedSpaceTypes = [
  ["phòng bệnh nội trú", "inpatientward"],
  ["phòng phẫu thuật", "operatingroom"],
  ["phòng hồi sức", "recoveryroom"],
  ["phòng trực", "dutyroom"],
  ["phòng vệ sinh", "restroom"],
] as const;

function getRoomColor({ spacetype, metadata }: Solid) {
  const type = spacetype.trim().toLowerCase();
  const name = metadata && typeof metadata === "object" && !Array.isArray(metadata) &&
    typeof metadata.name === "string" ? metadata.name.trim().toLowerCase() : "";
  const namedType = namedSpaceTypes.find(([prefix]) => name.startsWith(prefix))?.[1];
  return spaceColors[type] ?? (namedType ? spaceColors[namedType] : 0x95a5a6);
}

function stringList(value: Json): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : [];
}

function getFaceVertices(
  face: Face,
  edgesById: Map<string, Edge>,
  verticesById: Map<string, Vertex>,
): Vertex[] | null {
  const edgeIds = stringList(face.edge_list);
  if (edgeIds.length < 3) {
    return null;
  }

  const firstEdge = edgesById.get(edgeIds[0]);
  if (!firstEdge) {
    return null;
  }

  const startId = firstEdge.start_vertex;
  let currentId = firstEdge.end_vertex;
  const orderedIds = [startId, currentId];
  const usedEdges = new Set([edgeIds[0]]);

  while (usedEdges.size < edgeIds.length) {
    const nextEdgeId = edgeIds.find((edgeId) => {
      if (usedEdges.has(edgeId)) {
        return false;
      }

      const edge = edgesById.get(edgeId);
      return (
        edge !== undefined &&
        (edge.start_vertex === currentId || edge.end_vertex === currentId)
      );
    });

    if (!nextEdgeId) {
      return null;
    }

    const nextEdge = edgesById.get(nextEdgeId);
    if (!nextEdge) {
      return null;
    }

    currentId =
      nextEdge.start_vertex === currentId
        ? nextEdge.end_vertex
        : nextEdge.start_vertex;
    orderedIds.push(currentId);
    usedEdges.add(nextEdgeId);
  }

  if (currentId !== startId) {
    return null;
  }

  const polygon = orderedIds
    .slice(0, -1)
    .map((vertexId) => verticesById.get(vertexId));

  return polygon.length >= 3 && polygon.every(Boolean)
    ? (polygon as Vertex[])
    : null;
}

function makeRoomGeometry(polygon: Vertex[]): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(polygon[0].x, polygon[0].y);
  for (const vertex of polygon.slice(1)) {
    shape.lineTo(vertex.x, vertex.y);
  }
  shape.closePath();

  return new THREE.ExtrudeGeometry(shape, {
    depth: roomHeight,
    bevelEnabled: false,
    curveSegments: 1,
  });
}

export function buildFloorModel(data: GeometryData): FloorModel {
  const verticesById = new Map(
    data.vertices.map((vertex) => [vertex.vertexid, vertex]),
  );
  const edgesById = new Map(data.edges.map((edge) => [edge.edgeid, edge]));
  const facesById = new Map(data.faces.map((face) => [face.faceid, face]));
  const infoBySolidId = new Map(data.inforSolids.map((info) => [info.solidid, info]));
  const floorFacesBySolid = new Map<string, Face[]>();
  for (const face of data.faces) {
    if (face.surfacetype.toLowerCase() !== "floor") continue;
    const faces = floorFacesBySolid.get(face.solidid) ?? [];
    faces.push(face);
    floorFacesBySolid.set(face.solidid, faces);
  }
  const groups = new Map<number, THREE.Group>();
  const lod4Layer = new THREE.Group();
  lod4Layer.name = "lod-4-details";
  const networkLayer = new THREE.Group();
  networkLayer.name = "network-nodes-and-arcs";
  const rooms: Room[] = [];
  const roomFootprints: Lod4Footprint[] = [];
  let skippedCount = 0;

  for (const solid of data.solids) {
    const faces = stringList(solid.face_list)
      .map((faceId) => facesById.get(faceId))
      .filter((face): face is Face => face !== undefined);
    const polygon =
      [...new Set([...(floorFacesBySolid.get(solid.solidid) ?? []), ...faces])]
        .map((face) => getFaceVertices(face, edgesById, verticesById))
        .find((points) => points !== null) ?? null;

    const level = Number.isFinite(solid.floor_level)
      ? solid.floor_level
      : polygon ? Math.round(polygon.reduce((sum, vertex) => sum + vertex.z, 0) /
          polygon.length /
          4) + 1 : null;
    if (!polygon || level === null) {
      rooms.push({ solid, info: infoBySolidId.get(solid.solidid) ?? null, level, mesh: null });
      skippedCount += 1;
      continue;
    }
    let group = groups.get(level);
    if (!group) {
      group = new THREE.Group();
      group.name = `floor-${level}`;
      groups.set(level, group);
    }

    const geometry = makeRoomGeometry(polygon);
    const baseZ = polygon.reduce((sum, vertex) => sum + vertex.z, 0) /
      polygon.length;
    const info = infoBySolidId.get(solid.solidid) ?? null;
    const metadataRoomName = solid.metadata && typeof solid.metadata === "object" && !Array.isArray(solid.metadata) &&
      typeof solid.metadata.name === "string" ? solid.metadata.name : "";
    roomFootprints.push({ solidId: solid.solidid, name: metadataRoomName, spaceType: solid.spacetype, level, polygon, baseZ });
    const material = new THREE.MeshStandardMaterial({
      color: getRoomColor(solid),
      transparent: true,
      opacity: 1,
      roughness: 0.3,
    });
    const room = new THREE.Mesh(geometry, material);
    room.position.z = baseZ;
    room.userData.roomId = solid.solidid;

    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: 0xffffff }),
    );
    room.add(outline);

    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const label = makeRoomLabel(
      roomName({ solid, info, level, mesh: room }),
      new THREE.Vector2((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2),
      Math.max(box.max.x - box.min.x, box.max.y - box.min.y),
      roomHeight,
    );
    if (label) room.add(label);

    group.add(room);
    rooms.push({ solid, info, level, mesh: room });
  }

  for (const group of groups.values()) {
    group.add(makeFloorSlab(group));
  }

  const lod4Layout = computeLod4Layout(roomFootprints, data.nodes, data.nodeSolids, data.arcs, data.nodeDataWarnings);
  // Tạm tắt hiển thị node/arc mạng trên mô hình; dữ liệu vẫn dùng cho tìm đường.
  // addNetworkLayer(networkLayer, data.nodes, data.arcs, roomFootprints);
  if (lod4Layout.doors.length || lod4Layout.benches.length) {
    const lod4Assets = createLod4Assets();
    for (const door of lod4Layout.doors) addDoorMesh(lod4Layer, door, lod4Assets);
    for (const bench of lod4Layout.benches) addBenchMesh(lod4Layer, bench, lod4Assets);
  }

  return {
    floors: [...groups.entries()]
      .sort(([levelA], [levelB]) => levelA - levelB)
      .map(([level, group]) => ({ level, group })),
    rooms,
    skippedCount,
    routeLayer: Object.assign(new THREE.Group(), { name: "route" }),
    fireLayer: Object.assign(new THREE.Group(), { name: "fire" }),
    networkLayer,
    lod4Layer,
    lod4Warnings: lod4Layout.warnings,
  };
}

/* Tạm lưu phần dựng hình node/arc để có thể bật lại khi cần.
function addNetworkLayer(layer: THREE.Group, nodes: GeometryData["nodes"], arcs: GeometryData["arcs"], rooms: Lod4Footprint[]) {
  if (!nodes.length) return;
  const levelForZ = (z: number) => rooms.length ? rooms.reduce((best, room) =>
    Math.abs(room.baseZ - z) < Math.abs(best.baseZ - z) ? room : best, rooms[0]!) : null;
  const nodeById = new Map(nodes.map((node) => [node.nodeid, node]));
  const floorLevels = [...new Set(rooms.map((room) => room.level))].sort((a, b) => a - b);
  const minZ = rooms.length ? Math.min(...rooms.map((room) => room.baseZ)) : Math.min(...nodes.map((node) => node.z));
  const maxZ = rooms.length ? Math.max(...rooms.map((room) => room.baseZ)) + roomHeight : Math.max(...nodes.map((node) => node.z));
  const nodeRadius = Math.max(0.08, Math.min(0.22, (maxZ - minZ) / Math.max(floorLevels.length, 1) * 0.035));

  for (const arc of arcs) {
    const start = nodeById.get(arc.from_node);
    const end = nodeById.get(arc.to_node);
    if (!start || !end) continue;
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(start.x, start.y, start.z),
      new THREE.Vector3(end.x, end.y, end.z),
    ]);
    const material = new THREE.LineBasicMaterial({
      color: arc.is_blocked ? 0xff3b30 : 0x00e5ff,
      transparent: true,
      opacity: arc.is_blocked ? 0.95 : 0.72,
      depthTest: false,
    });
    const line = new THREE.Line(geometry, material);
    line.name = `network-arc-${arc.arcid}`;
    const closestRoom = levelForZ((start.z + end.z) / 2);
    line.userData.levels = closestRoom ? [closestRoom.level] : undefined;
    line.renderOrder = 20;
    layer.add(line);
  }

  const materials = {
    normal: new THREE.MeshBasicMaterial({ color: 0xffea00, depthTest: false }),
    exit: new THREE.MeshBasicMaterial({ color: 0xff4dff, depthTest: false }),
  };
  const geometry = new THREE.SphereGeometry(nodeRadius, 10, 8);
  for (const node of nodes) {
    const marker = new THREE.Mesh(geometry, node.is_emergency_exit ? materials.exit : materials.normal);
    marker.position.set(node.x, node.y, node.z);
    marker.name = `network-node-${node.nodeid}`;
    const closestRoom = levelForZ(node.z);
    marker.userData.levels = closestRoom ? [closestRoom.level] : undefined;
    marker.renderOrder = 21;
    layer.add(marker);
  }
}
*/

type Lod4Assets = {
  unitBox: THREE.BoxGeometry;
  frameMaterial: THREE.MeshStandardMaterial;
  doorMaterial: THREE.MeshStandardMaterial;
  benchWood: THREE.MeshStandardMaterial;
  benchMetal: THREE.MeshStandardMaterial;
};

function createLod4Assets(): Lod4Assets {
  return {
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    frameMaterial: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }),
    doorMaterial: new THREE.MeshStandardMaterial({ color: 0x9a6b45, roughness: 0.75 }),
    benchWood: new THREE.MeshStandardMaterial({ color: 0x8b6245, roughness: 0.75 }),
    benchMetal: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.35 }),
  };
}

function addDoorMesh(layer: THREE.Group, door: Lod4Door, assets: Lod4Assets) {
  const group = new THREE.Group();
  group.name = `room-door-${door.solidId}`;
  group.userData.level = door.level;
  const tangentAngle = Math.atan2(door.tangent.y, door.tangent.x);
  const localY = { x: -door.tangent.y, y: door.tangent.x };
  const normalSign = door.normal.x * localY.x + door.normal.y * localY.y >= 0 ? 1 : -1;
  group.position.set(door.position.x + door.normal.x * 0.06, door.position.y + door.normal.y * 0.06, door.baseZ);
  group.rotation.z = tangentAngle;
  const frame = new THREE.Mesh(assets.unitBox, assets.frameMaterial);
  frame.scale.set(lod4Config.doorWidth + 0.16, 0.12, lod4Config.doorHeight + 0.12);
  frame.position.set(0, normalSign * 0.06, (lod4Config.doorHeight + 0.12) / 2);
  group.add(frame);
  const leaf = new THREE.Mesh(assets.unitBox, assets.doorMaterial);
  leaf.scale.set(lod4Config.doorWidth, 0.06, lod4Config.doorHeight);
  leaf.position.set(0, normalSign * 0.07, lod4Config.doorHeight / 2);
  group.add(leaf);
  layer.add(group);
}

function addBenchMesh(layer: THREE.Group, bench: Lod4Bench, assets: Lod4Assets) {
  const group = new THREE.Group();
  group.name = bench.compact ? "compact-corridor-bench" : "corridor-bench";
  group.userData.level = bench.level;
  const tangentAngle = Math.atan2(bench.tangent.y, bench.tangent.x);
  const localY = { x: -bench.tangent.y, y: bench.tangent.x };
  const wallDirection = { x: -bench.normal.x, y: -bench.normal.y };
  const backSign = wallDirection.x * localY.x + wallDirection.y * localY.y >= 0 ? 1 : -1;
  group.position.set(bench.center.x, bench.center.y, bench.baseZ);
  group.rotation.z = tangentAngle;
  const seatDepth = lod4Config.benchDepth;
  const seatHeight = 0.46;
  const seat = new THREE.Mesh(assets.unitBox, assets.benchWood);
  seat.scale.set(bench.length, seatDepth, 0.12);
  seat.position.z = seatHeight;
  group.add(seat);
  const back = new THREE.Mesh(assets.unitBox, assets.benchWood);
  back.scale.set(bench.length, 0.1, 0.48);
  back.position.set(0, backSign * (seatDepth / 2 + 0.05), seatHeight + 0.28);
  group.add(back);
  const legCount = Math.max(2, Math.ceil(bench.length / 1.5) + 1);
  for (let index = 0; index < legCount; index += 1) {
    const along = (index / (legCount - 1) - 0.5) * bench.length * 0.9;
    const leg = new THREE.Mesh(assets.unitBox, assets.benchMetal);
    leg.scale.set(0.08, 0.08, seatHeight);
    leg.position.set(along, 0, seatHeight / 2);
    group.add(leg);
  }
  layer.add(group);
}
function makeFloorSlab(rooms: THREE.Group) {
  const bounds = new THREE.Box3().setFromObject(rooms);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const thickness = 0.24;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(size.x+3, size.y+3, thickness),
    new THREE.MeshStandardMaterial({ color: 0x596579, roughness: 0.9 }),
  );
  slab.name = "floor-slab";
  slab.position.set(center.x, center.y, bounds.min.z - thickness / 2 - 0.001);
  return slab;
}

