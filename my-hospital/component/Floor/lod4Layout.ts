import type { DbArc, DbNode, DbNodeSolid } from "@/lib/dijkstra";

export type Point2 = { x: number; y: number };
export type Lod4Footprint = {
  solidId: string;
  name: string;
  spaceType: string;
  level: number;
  baseZ: number;
  polygon: Point2[];
};

export type Lod4Door = {
  solidId: string;
  level: number;
  baseZ: number;
  position: Point2;
  tangent: Point2;
  normal: Point2;
  edgeStart: Point2;
  edgeEnd: Point2;
  clearancePolygon: Point2[];
};

export type Lod4Bench = {
  level: number;
  baseZ: number;
  center: Point2;
  tangent: Point2;
  normal: Point2;
  length: number;
  compact: boolean;
  physicalPolygon: Point2[];
  frontClearancePolygon: Point2[];
};

export type Lod4Layout = { doors: Lod4Door[]; benches: Lod4Bench[]; warnings: string[] };

export const lod4Config = {
  doorWidth: 0.9,
  doorHeight: 2.1,
  doorEdgeBuffer: 0.12,
  doorClearanceWidth: 1.2,
  doorClearanceDepth: 1.2,
  benchLengthMin: 1.35,
  benchLengthMax: 5,
  compactBenchLength: 0.9,
  compactBenchMinimum: 0.75,
  benchDepth: 0.42,
  benchWallClearance: 0.5,
  benchBackProjection: 0.31,
  benchFrontClearance: 1.2,
  benchDoorBuffer: 0.3,
  benchEndBuffer: 0.2,
  serviceBenchMaxLength: 3,
  serviceBenchCounterClearance: 1.2,
  serviceGapBenchLength: 1.35,
  routeClearanceBuffer: 0.4,
  minimumEdgeOverlap: 0.6,
  transitExclusionBuffer: 2,
} as const;

type Edge = { start: Point2; end: Point2; tangent: Point2; normal: Point2; length: number };
type Box = { center: Point2; tangent: Point2; normal: Point2; halfTangent: number; halfNormal: number };
type RoomBounds = Lod4Footprint & { minX: number; maxX: number; minY: number; maxY: number };

export function computeLod4Layout(
  footprints: Lod4Footprint[],
  nodes: DbNode[],
  nodeSolids: DbNodeSolid[],
  arcs: DbArc[],
  inputWarnings: string[] = [],
): Lod4Layout {
  const rooms: RoomBounds[] = footprints.map((room) => ({
    ...room,
    minX: Math.min(...room.polygon.map((point) => point.x)),
    maxX: Math.max(...room.polygon.map((point) => point.x)),
    minY: Math.min(...room.polygon.map((point) => point.y)),
    maxY: Math.max(...room.polygon.map((point) => point.y)),
  }));
  const nodeById = new Map(nodes.map((node) => [node.nodeid, node]));
  const networkSegments = makeNetworkSegments(nodes, arcs);
  const nodesByRoom = new Map<string, DbNode[]>();
  for (const link of nodeSolids) {
    const node = nodeById.get(link.nodeid);
    if (node) nodesByRoom.set(link.solidid, [...(nodesByRoom.get(link.solidid) ?? []), node]);
  }

  const doors: Lod4Door[] = [];
  const warnings: string[] = [...inputWarnings];
  for (const room of rooms) {
    if (!isDoorEligible(room)) continue;
    const roomNodes = (nodesByRoom.get(room.solidId) ?? []).filter((node) => !node.is_emergency_exit);
    const result = findDoor(room, roomNodes, rooms);
    if (result.door) doors.push(result.door);
    else warnings.push(`Door for ${room.name}: ${result.reason}.`);
  }

  const doorsByRoom = new Map(doors.map((door) => [door.solidId, door]));
  const benches: Lod4Bench[] = [];
  const roomBounds = rooms.reduce((bounds, room) => ({
    minX: Math.min(bounds.minX, room.minX),
    maxX: Math.max(bounds.maxX, room.maxX),
    minY: Math.min(bounds.minY, room.minY),
    maxY: Math.max(bounds.maxY, room.maxY),
  }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  for (const room of rooms) {
    if (!requiresBench(room)) continue;
    const door = doorsByRoom.get(room.solidId);
    if (!door) {
      warnings.push(`Bench for ${room.name}: no valid hallway-facing door was found.`);
      continue;
    }
    const result = evaluateBenchSlots(room, door, rooms, doors, benches, roomBounds);
    if (result.bench) benches.push(result.bench);
    else warnings.push(`Bench for ${room.name}: ${result.reason}.`);
  }
  for (const room of rooms) {
    if (!isTargetServiceCounter(room)) continue;
    const result = evaluateServiceCounterBench(room, rooms, doors, benches, roomBounds);
    if (result.bench) benches.push(result.bench);
    else warnings.push(`Bench for ${room.name}: ${result.reason}.`);
  }
  const gapBench = evaluateBenchBetweenServiceCounters(rooms, doors, benches, roomBounds, networkSegments);
  if (gapBench.bench) benches.push(gapBench.bench);
  else if (gapBench.reason) warnings.push(`Bench between registration and payment counters: ${gapBench.reason}.`);
  if (!benches.length && !warnings.some((warning) => warning.includes("Bench for"))) {
    warnings.push("No patient or clinic room has a door opening to a clear, sufficiently wide space for a bench.");
  }
  return { doors, benches, warnings };
}

function requiresBench(room: Lod4Footprint) {
  const label = normalize(`${room.name} ${room.spaceType}`);
  return /inpatient|patientward|ward|consultation|consulting|clinic|phong benh|phong kham/.test(label);
}

function isTargetServiceCounter(room: Lod4Footprint) {
  const label = normalize(`${room.name} ${room.spaceType}`);
  return /quay dang ky|quay thanh toan|registration counter|payment counter/.test(label);
}

function evaluateServiceCounterBench(
  room: RoomBounds,
  rooms: RoomBounds[],
  doors: Lod4Door[],
  existingBenches: Lod4Bench[],
  building: { minX: number; maxX: number; minY: number; maxY: number },
) {
  const edges = [
    { distance: room.minX - building.minX, axis: "x" as const, edge: room.minX, direction: -1, start: room.minY, end: room.maxY },
    { distance: building.maxX - room.maxX, axis: "x" as const, edge: room.maxX, direction: 1, start: room.minY, end: room.maxY },
    { distance: room.minY - building.minY, axis: "y" as const, edge: room.minY, direction: -1, start: room.minX, end: room.maxX },
    { distance: building.maxY - room.maxY, axis: "y" as const, edge: room.maxY, direction: 1, start: room.minX, end: room.maxX },
  ].filter((candidate) => candidate.distance >= lod4Config.serviceBenchCounterClearance + lod4Config.benchBackProjection +
    lod4Config.benchDepth / 2 + lod4Config.benchFrontClearance);
  edges.sort((a, b) => a.distance - b.distance);
  for (const edge of edges) {
    const available = edge.end - edge.start - 2 * lod4Config.benchEndBuffer;
    const length = Math.min(lod4Config.serviceBenchMaxLength, available);
    if (length < lod4Config.benchLengthMin) continue;
    const tangent = edge.axis === "x" ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const normal = edge.axis === "x" ? { x: edge.direction, y: 0 } : { x: 0, y: edge.direction };
    const along = (edge.start + edge.end) / 2;
    const wallPosition = edge.axis === "x" ? { x: edge.edge, y: along } : { x: along, y: edge.edge };
    const center = add(wallPosition, scale(normal, lod4Config.serviceBenchCounterClearance + lod4Config.benchBackProjection));
    const physicalPolygon = boxPolygon(orientedBox(center, tangent, normal, length / 2, lod4Config.benchBackProjection));
    const frontClearancePolygon = boxPolygon(orientedBox(
      add(center, scale(normal, lod4Config.benchDepth / 2 + lod4Config.benchFrontClearance / 2 + 0.02)),
      tangent,
      normal,
      length / 2,
      lod4Config.benchFrontClearance / 2,
    ));
    const polygons = [physicalPolygon, frontClearancePolygon];
    if (polygons.some((polygon) => !insideBounds(polygon, building))) continue;
    if (polygons.some((polygon) => rooms.some((other) => other.level === room.level &&
      polygonsIntersect(polygon, other.polygon)))) continue;
    if (polygons.some((polygon) => doors.some((other) => other.level === room.level &&
      polygonsIntersect(polygon, other.clearancePolygon)))) continue;
    if (polygons.some((polygon) => existingBenches.some((other) => other.level === room.level &&
      (polygonsIntersect(polygon, other.physicalPolygon) || polygonsIntersect(polygon, other.frontClearancePolygon))))) continue;
    if (polygons.some((polygon) => nearTransitExclusion(polygon, room.level, rooms))) continue;
    return {
      bench: {
        level: room.level,
        baseZ: room.baseZ,
        center,
        tangent,
        normal,
        length,
        compact: false,
        physicalPolygon,
        frontClearancePolygon,
      } satisfies Lod4Bench,
      reason: "",
    };
  }
  return { bench: null, reason: "no clear strip between this counter and the floor edge" };
}

type NetworkSegment = { start: Point2; end: Point2 };

function makeNetworkSegments(nodes: DbNode[], arcs: DbArc[]): NetworkSegment[] {
  const byId = new Map(nodes.map((node) => [node.nodeid, node]));
  return arcs.flatMap((arc) => {
    if (arc.is_blocked) return [];
    const start = byId.get(arc.from_node);
    const end = byId.get(arc.to_node);
    if (!start || !end || Math.abs(start.z - end.z) > 0.5) return [];
    return [{ start: { x: start.x, y: start.y }, end: { x: end.x, y: end.y } }];
  });
}

function evaluateBenchBetweenServiceCounters(
  rooms: RoomBounds[],
  doors: Lod4Door[],
  existingBenches: Lod4Bench[],
  building: { minX: number; maxX: number; minY: number; maxY: number },
  networkSegments: NetworkSegment[],
) {
  const registration = rooms.find((room) => /quay dang ky|registration counter/.test(normalize(room.name + " " + room.spaceType)));
  const payment = rooms.find((room) => /quay thanh toan|payment counter/.test(normalize(room.name + " " + room.spaceType)));
  if (!registration || !payment || registration.level !== payment.level) return { bench: null, reason: "the two counters are not both present on the same floor" };

  const overlapY = Math.min(registration.maxY, payment.maxY) - Math.max(registration.minY, payment.minY);
  const overlapX = Math.min(registration.maxX, payment.maxX) - Math.max(registration.minX, payment.minX);
  let edgeX: number;
  let directionX: number;
  let tangent: Point2;
  let normal: Point2;
  let tangentStart: number;
  let tangentEnd: number;
  if (overlapY > lod4Config.minimumEdgeOverlap &&
    (registration.maxX <= payment.minX || payment.maxX <= registration.minX)) {
    const registrationIsLeft = registration.maxX <= payment.minX;
    edgeX = registrationIsLeft ? registration.maxX : registration.minX;
    directionX = registrationIsLeft ? 1 : -1;
    tangent = { x: 0, y: 1 };
    normal = { x: directionX, y: 0 };
    tangentStart = Math.max(registration.minY, payment.minY) + lod4Config.benchEndBuffer;
    tangentEnd = Math.min(registration.maxY, payment.maxY) - lod4Config.benchEndBuffer;
  } else if (overlapX > lod4Config.minimumEdgeOverlap &&
    (registration.maxY <= payment.minY || payment.maxY <= registration.minY)) {
    const registrationIsBelow = registration.maxY <= payment.minY;
    const edgeY = registrationIsBelow ? registration.maxY : registration.minY;
    edgeX = edgeY;
    directionX = registrationIsBelow ? 1 : -1;
    tangent = { x: 1, y: 0 };
    normal = { x: 0, y: directionX };
    tangentStart = Math.max(registration.minX, payment.minX) + lod4Config.benchEndBuffer;
    tangentEnd = Math.min(registration.maxX, payment.maxX) - lod4Config.benchEndBuffer;
  } else {
    return { bench: null, reason: "there is no open aligned gap between the two counters" };
  }

  const length = lod4Config.serviceGapBenchLength;
  if (tangentEnd - tangentStart < length) return { bench: null, reason: "the shared edge is too short" };
  const midpoint = (tangentStart + tangentEnd) / 2;
  const firstCenter = midpoint - length / 2;
  const lastCenter = midpoint + length / 2;
  const candidates: number[] = [];
  for (let offset = firstCenter; offset <= lastCenter + 1e-6; offset += 0.1) candidates.push(offset);
  candidates.sort((a, b) => Math.abs(a - midpoint) - Math.abs(b - midpoint));
  const boundary = edgeX;
  for (const along of candidates) {
    const wallPosition = tangent.x === 0 ? { x: boundary, y: along } : { x: along, y: boundary };
    const center = add(wallPosition, scale(normal, lod4Config.benchWallClearance + lod4Config.benchBackProjection));
    const physicalPolygon = boxPolygon(orientedBox(center, tangent, normal, length / 2, lod4Config.benchBackProjection));
    const frontClearancePolygon = boxPolygon(orientedBox(
      add(center, scale(normal, lod4Config.benchDepth / 2 + lod4Config.benchFrontClearance / 2 + 0.02)),
      tangent,
      normal,
      length / 2,
      lod4Config.benchFrontClearance / 2,
    ));
    const polygons = [physicalPolygon, frontClearancePolygon];
    if (polygons.some((polygon) => !insideBounds(polygon, building))) continue;
    if (polygons.some((polygon) => rooms.some((room) => room.level === registration.level &&
      polygonsIntersect(polygon, room.polygon)))) continue;
    if (polygons.some((polygon) => doors.some((door) => door.level === registration.level &&
      polygonsIntersect(polygon, door.clearancePolygon)))) continue;
    if (polygons.some((polygon) => existingBenches.some((bench) => bench.level === registration.level &&
      (polygonsIntersect(polygon, bench.physicalPolygon) || polygonsIntersect(polygon, bench.frontClearancePolygon))))) continue;
    if (polygons.some((polygon) => networkSegments.some((segment) => networkIntersectsPolygon(segment, polygon)))) continue;
    if (polygons.some((polygon) => nearTransitExclusion(polygon, registration.level, rooms))) continue;
    return {
      bench: {
        level: registration.level,
        baseZ: registration.baseZ,
        center,
        tangent,
        normal,
        length,
        compact: false,
        physicalPolygon,
        frontClearancePolygon,
      } satisfies Lod4Bench,
      reason: "",
    };
  }
  return { bench: null, reason: "every candidate overlaps the routed walkway, a room, or a required clearance zone" };
}

function networkIntersectsPolygon(segment: NetworkSegment, polygon: Point2[]) {
  const delta = subtract(segment.end, segment.start);
  const length = Math.hypot(delta.x, delta.y);
  if (!length) return polygon.some((point) => distanceSquared(point, segment.start) <= lod4Config.routeClearanceBuffer ** 2);
  const tangent = scale(delta, 1 / length);
  const normal = { x: -tangent.y, y: tangent.x };
  const corridor = boxPolygon(orientedBox(
    scale(add(segment.start, segment.end), 0.5),
    tangent,
    normal,
    length / 2 + lod4Config.routeClearanceBuffer,
    lod4Config.routeClearanceBuffer,
  ));
  return polygonsIntersect(corridor, polygon);
}

function evaluateBenchSlots(
  room: RoomBounds,
  door: Lod4Door,
  rooms: RoomBounds[],
  doors: Lod4Door[],
  existingBenches: Lod4Bench[],
  building: { minX: number; maxX: number; minY: number; maxY: number },
) {
  if (isRestrictedBenchRoom(room)) return { bench: null, reason: "the room is an operating, emergency, recovery, stair, elevator, or exit area" };
  const start = Math.min(dot(door.edgeStart, door.tangent), dot(door.edgeEnd, door.tangent)) + lod4Config.benchEndBuffer;
  const end = Math.max(dot(door.edgeStart, door.tangent), dot(door.edgeEnd, door.tangent)) - lod4Config.benchEndBuffer;
  const doorCoordinate = dot(door.position, door.tangent);
  const exclusionHalf = lod4Config.doorWidth / 2 + lod4Config.benchDoorBuffer;
  const intervals = [
    { start, end: Math.min(end, doorCoordinate - exclusionHalf) },
    { start: Math.max(start, doorCoordinate + exclusionHalf), end },
  ].sort((a, b) => (b.end - b.start) - (a.end - a.start));
  const slots = intervals.flatMap((interval) => {
    const available = interval.end - interval.start;
    if (available < lod4Config.compactBenchMinimum) return [];
    const options: Array<{ interval: typeof interval; length: number; compact: boolean }> = [];
    if (available >= lod4Config.benchLengthMin) {
      options.push({ interval, length: Math.min(lod4Config.benchLengthMax, available), compact: false });
    }
    options.push({ interval, length: Math.min(lod4Config.compactBenchLength, available), compact: true });
    return options;
  }).sort((a, b) => Number(a.compact) - Number(b.compact) ||
    (b.interval.end - b.interval.start) - (a.interval.end - a.interval.start));
  let rejectReason = "neither side of the door has enough length for a bench";
  for (const slot of slots) {
    const { interval, length, compact } = slot;
    const along = (interval.start + interval.end) / 2;
    const wallPosition = add(door.position, scale(door.tangent, along - doorCoordinate));
    const center = add(wallPosition, scale(door.normal, lod4Config.benchWallClearance + lod4Config.benchBackProjection));
    const physicalPolygon = boxPolygon(orientedBox(
      center, door.tangent, door.normal, length / 2, lod4Config.benchBackProjection,
    ));
    const frontClearancePolygon = boxPolygon(orientedBox(
      add(center, scale(door.normal, lod4Config.benchDepth / 2 + lod4Config.benchFrontClearance / 2 + 0.02)),
      door.tangent, door.normal, length / 2, lod4Config.benchFrontClearance / 2,
    ));
    const polygons = [physicalPolygon, frontClearancePolygon];
    if (polygons.some((polygon) => !insideBounds(polygon, building))) {
      rejectReason = "the candidate extends beyond the floor footprint";
      continue;
    }
    if (polygons.some((polygon) => rooms.some((other) => other.level === room.level &&
      polygonsIntersect(polygon, other.polygon)))) {
      rejectReason = "the bench or its front clearance intersects another room";
      continue;
    }
    if (polygons.some((polygon) => doors.some((other) => other.level === room.level &&
      polygonsIntersect(polygon, other.clearancePolygon)))) {
      rejectReason = "the bench overlaps a door clearance zone";
      continue;
    }
    if (polygons.some((polygon) => existingBenches.some((other) => other.level === room.level &&
      (polygonsIntersect(polygon, other.physicalPolygon) || polygonsIntersect(polygon, other.frontClearancePolygon))))) {
      rejectReason = "the bench overlaps another bench or its clear area";
      continue;
    }
    if (polygons.some((polygon) => nearTransitExclusion(polygon, room.level, rooms))) {
      rejectReason = "the position is inside a stair, elevator, or exit exclusion buffer";
      continue;
    }
    return {
      bench: {
        level: room.level,
        baseZ: room.baseZ,
        center,
        tangent: door.tangent,
        normal: door.normal,
        length,
        compact,
        physicalPolygon,
        frontClearancePolygon,
      } satisfies Lod4Bench,
      reason: "",
    };
  }
  return { bench: null, reason: rejectReason };
}

function insideBounds(polygon: Point2[], bounds: { minX: number; maxX: number; minY: number; maxY: number }) {
  return polygon.every((point) => point.x >= bounds.minX && point.x <= bounds.maxX &&
    point.y >= bounds.minY && point.y <= bounds.maxY);
}

function nearTransitExclusion(polygon: Point2[], level: number, rooms: RoomBounds[]) {
  const xs = polygon.map((point) => point.x);
  const ys = polygon.map((point) => point.y);
  const margin = lod4Config.transitExclusionBuffer;
  return rooms.some((room) => isTransitRoom(room) && room.level === level &&
    Math.min(...xs) < room.maxX + margin && Math.max(...xs) > room.minX - margin &&
    Math.min(...ys) < room.maxY + margin && Math.max(...ys) > room.minY - margin);
}

function findDoor(room: RoomBounds, nodes: DbNode[], rooms: RoomBounds[]) {
  if (!nodes.length) return { door: null, reason: "no network node is linked to this room" };
  const edges = polygonEdges(room.polygon);
  const candidates: Array<{ door: Lod4Door; distance: number }> = [];
  let foundFacingEdge = false;
  let blockedClearance = false;
  for (const node of nodes) {
    if (Math.abs(node.z - room.baseZ) > 1.5) continue;
    const nodePoint = { x: node.x, y: node.y };
    const nodeInside = pointInPolygon(nodePoint, room.polygon);
    const center = polygonCentroid(room.polygon);
    for (const edge of edges) {
      if (edge.length < lod4Config.doorWidth + lod4Config.doorEdgeBuffer * 2) continue;
      const position = projectToSegment(nodePoint, edge.start, edge.end);
      const toNode = subtract(nodePoint, nodeInside ? center : position);
      if (dot(toNode, edge.normal) <= 0) continue;
      foundFacingEdge = true;
      const tangentOffset = dot(subtract(position, edge.start), edge.tangent);
      const clampedOffset = clamp(
        tangentOffset,
        lod4Config.doorWidth / 2 + lod4Config.doorEdgeBuffer,
        edge.length - lod4Config.doorWidth / 2 - lod4Config.doorEdgeBuffer,
      );
      const doorPosition = add(edge.start, scale(edge.tangent, clampedOffset));
      const clearance = orientedBox(
        add(doorPosition, scale(edge.normal, lod4Config.doorClearanceDepth / 2 + 0.03)),
        edge.tangent,
        edge.normal,
        lod4Config.doorClearanceWidth / 2,
        lod4Config.doorClearanceDepth / 2,
      );
      if (rooms.some((other) => other.level === room.level && polygonsIntersect(boxPolygon(clearance), other.polygon))) {
        blockedClearance = true;
        continue;
      }
      candidates.push({
        door: {
          solidId: room.solidId,
          level: room.level,
          baseZ: room.baseZ,
          position: doorPosition,
          tangent: edge.tangent,
          normal: edge.normal,
          edgeStart: edge.start,
          edgeEnd: edge.end,
          clearancePolygon: boxPolygon(clearance),
        },
        distance: distanceSquared(nodePoint, doorPosition),
      });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  if (candidates[0]) return { door: candidates[0].door, reason: "" };
  if (!foundFacingEdge) return { door: null, reason: "the linked node is not outside any room edge" };
  return { door: null, reason: blockedClearance ? "the door clearance zone is blocked by another room" : "no room edge is wide enough for the door" };
}

function isDoorEligible(room: Lod4Footprint) {
  return !/quay|counter/.test(normalize(room.name + " " + room.spaceType));
}

function isTransitRoom(room: Lod4Footprint) {
  return /cau thang|thang may|stair|elevator|lift|loi thoat|exit|thoat hiem/
    .test(normalize(room.name + " " + room.spaceType));
}

function isRestrictedBenchRoom(room: Lod4Footprint) {
  return isTransitRoom(room) || /phau thuat|operating|surgery|cap cuu|emergency|hoi suc|recovery/
    .test(normalize(room.name + " " + room.spaceType));
}

function polygonEdges(polygon: Point2[]): Edge[] {
  const ccw = signedArea(polygon) > 0;
  return polygon.map((start, index) => {
    const end = polygon[(index + 1) % polygon.length];
    const delta = subtract(end, start);
    const length = Math.hypot(delta.x, delta.y);
    const tangent = { x: delta.x / length, y: delta.y / length };
    const normal = ccw ? { x: tangent.y, y: -tangent.x } : { x: -tangent.y, y: tangent.x };
    return { start, end, tangent, normal, length };
  }).filter((edge) => edge.length > 0);
}

function orientedBox(center: Point2, tangent: Point2, normal: Point2, halfTangent: number, halfNormal: number): Box {
  return { center, tangent, normal, halfTangent, halfNormal };
}

function boxPolygon(box: Box): Point2[] {
  return [
    add(add(box.center, scale(box.tangent, box.halfTangent)), scale(box.normal, box.halfNormal)),
    add(add(box.center, scale(box.tangent, -box.halfTangent)), scale(box.normal, box.halfNormal)),
    add(add(box.center, scale(box.tangent, -box.halfTangent)), scale(box.normal, -box.halfNormal)),
    add(add(box.center, scale(box.tangent, box.halfTangent)), scale(box.normal, -box.halfNormal)),
  ];
}

function polygonsIntersect(a: Point2[], b: Point2[]) {
  return ![...a, ...b].some((_, index, points) => {
    const polygon = index < a.length ? a : b;
    const edgeIndex = index < a.length ? index : index - a.length;
    const start = polygon[edgeIndex];
    const end = polygon[(edgeIndex + 1) % polygon.length];
    const edge = subtract(end, start);
    const axis = { x: -edge.y, y: edge.x };
    const project = (pointsToProject: Point2[]) => pointsToProject.map((point) => dot(point, axis));
    const pa = project(a);
    const pb = project(b);
    return Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa);
  });
}

function projectToSegment(point: Point2, start: Point2, end: Point2) {
  const segment = subtract(end, start);
  const lengthSquared = dot(segment, segment);
  const t = lengthSquared ? clamp(dot(subtract(point, start), segment) / lengthSquared, 0, 1) : 0;
  return add(start, scale(segment, t));
}

function pointInPolygon(point: Point2, polygon: Point2[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function signedArea(points: Point2[]) {
  return points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function polygonCentroid(points: Point2[]): Point2 {
  const area = signedArea(points);
  if (Math.abs(area) < 1e-8) {
    return points.reduce((sum, point) => add(sum, scale(point, 1 / points.length)), { x: 0, y: 0 });
  }
  const weighted = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length];
    const factor = point.x * next.y - next.x * point.y;
    return { x: sum.x + (point.x + next.x) * factor, y: sum.y + (point.y + next.y) * factor };
  }, { x: 0, y: 0 });
  return { x: weighted.x / (6 * area), y: weighted.y / (6 * area) };
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function add(a: Point2, b: Point2): Point2 { return { x: a.x + b.x, y: a.y + b.y }; }
function subtract(a: Point2, b: Point2): Point2 { return { x: a.x - b.x, y: a.y - b.y }; }
function scale(point: Point2, factor: number): Point2 { return { x: point.x * factor, y: point.y * factor }; }
function dot(a: Point2, b: Point2) { return a.x * b.x + a.y * b.y; }
function distanceSquared(a: Point2, b: Point2) { const d = subtract(a, b); return dot(d, d); }
function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }
