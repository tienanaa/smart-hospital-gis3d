import * as THREE from "three";
import type { Room } from "./types";

const exteriorConfig = {
  floorHeight: 4,
  margin: 0.35,
  wallThickness: 0.12,
  bandHeight: 0.24,
  bandThickness: 0.2,
  columnSize: 0.26,
  columnSpacing: 6,
  windowHeight: 1.25,
  windowCenterZ: 1.85,
  roofThickness: 0.22,
  parapetHeight: 0.45,
  entranceWidth: 4.8,
  entranceHeight: 3.1,
  canopyDepth: 1.2,
  sideExitY: 11.5,
  sideExitWidth: 1.8,
  sideExitHeight: 2.4,
  sideCanopyDepth: 0.8,
  signBoardWidth: 3.2,
  signBoardHeight: 1.7,
  crossLength: 1.15,
  crossThickness: 0.34,
} as const;

type ExteriorAssets = {
  unitBox: THREE.BoxGeometry;
  wallMaterial: THREE.MeshStandardMaterial;
  frameMaterial: THREE.MeshStandardMaterial;
  windowMaterial: THREE.MeshStandardMaterial;
  roofMaterial: THREE.MeshStandardMaterial;
  sideDoorMaterial: THREE.MeshStandardMaterial;
  exitSignMaterial: THREE.MeshStandardMaterial;
  signBoardMaterial: THREE.MeshStandardMaterial;
  crossMaterial: THREE.MeshStandardMaterial;
};

function createExteriorAssets(): ExteriorAssets {
  return {
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    wallMaterial: new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      roughness: 0.6,
    }),
    frameMaterial: new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.65,
    }),
    windowMaterial: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      roughness: 0.25,
      metalness: 0.2,
    }),
    roofMaterial: new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.72,
      roughness: 0.85,
    }),
    sideDoorMaterial: new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.25,
    }),
    exitSignMaterial: new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x14532d,
      roughness: 0.35,
    }),
    signBoardMaterial: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
    }),
    crossMaterial: new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x7f1d1d,
      roughness: 0.4,
    }),
  };
}

/**
 * Dựng lớp mặt ngoài bệnh viện đơn giản từ bounding box các phòng hiện có:
 * tường bao kính mờ, cột + dải phân tầng, cửa sổ ngang, mái bằng + sảnh chính + chữ thập đỏ.
 */
export function buildExteriorLayer(rooms: Room[]): THREE.Group {
  const layer = new THREE.Group();
  layer.name = "hospital-exterior";

  const bounds = new THREE.Box3();
  let hasMesh = false;
  let maxLevel = 1;

  for (const room of rooms) {
    if (!room.mesh) continue;
    room.mesh.geometry.computeBoundingBox();
    const box = room.mesh.geometry.boundingBox;
    if (!box) continue;
    const z = room.mesh.position.z;
    bounds.expandByPoint(new THREE.Vector3(box.min.x, box.min.y, box.min.z + z));
    bounds.expandByPoint(new THREE.Vector3(box.max.x, box.max.y, box.max.z + z));
    hasMesh = true;
    if (room.level !== null && room.level > maxLevel) maxLevel = room.level;
  }

  if (!hasMesh) return layer;

  const assets = createExteriorAssets();
  const addBox = (
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    material: THREE.MeshStandardMaterial,
  ) => {
    const mesh = new THREE.Mesh(assets.unitBox, material);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    layer.add(mesh);
    return mesh;
  };

  const minX = bounds.min.x - exteriorConfig.margin;
  const maxX = bounds.max.x + exteriorConfig.margin;
  const minY = bounds.min.y - exteriorConfig.margin;
  const maxY = bounds.max.y + exteriorConfig.margin;
  const baseZ = bounds.min.z;
  const totalHeight = maxLevel * exteriorConfig.floorHeight;
  const topZ = baseZ + totalHeight;

  const width = maxX - minX;
  const depth = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = baseZ + totalHeight / 2;

  // 1. 4 mặt tường bao kính mờ bán trong suốt
  const wt = exteriorConfig.wallThickness;
  addBox(centerX, minY, centerZ, width, wt, totalHeight, assets.wallMaterial);
  addBox(centerX, maxY, centerZ, width, wt, totalHeight, assets.wallMaterial);
  addBox(minX, centerY, centerZ, wt, depth, totalHeight, assets.wallMaterial);
  addBox(maxX, centerY, centerZ, wt, depth, totalHeight, assets.wallMaterial);

  // 2. Dải phân tầng ngang ở các cao độ sàn (z = 0, 4, 8, 12)
  const bt = exteriorConfig.bandThickness;
  const bh = exteriorConfig.bandHeight;
  for (let floor = 0; floor <= maxLevel; floor += 1) {
    const z = baseZ + floor * exteriorConfig.floorHeight;
    addBox(centerX, minY, z, width + bt, bt, bh, assets.frameMaterial);
    addBox(centerX, maxY, z, width + bt, bt, bh, assets.frameMaterial);
    addBox(minX, centerY, z, bt, depth + bt, bh, assets.frameMaterial);
    addBox(maxX, centerY, z, bt, depth + bt, bh, assets.frameMaterial);
  }

  // 3. Hệ cột đứng ở 4 góc và dọc mặt trước/sau
  const cs = exteriorConfig.columnSize;
  const xCount = Math.max(2, Math.round(width / exteriorConfig.columnSpacing));
  for (let index = 0; index <= xCount; index += 1) {
    const x = minX + (width * index) / xCount;
    addBox(x, minY, centerZ, cs, cs, totalHeight, assets.frameMaterial);
    addBox(x, maxY, centerZ, cs, cs, totalHeight, assets.frameMaterial);
  }
  const yCount = Math.max(2, Math.round(depth / exteriorConfig.columnSpacing));
  for (let index = 1; index < yCount; index += 1) {
    const y = minY + (depth * index) / yCount;
    addBox(minX, y, centerZ, cs, cs, totalHeight, assets.frameMaterial);
    addBox(maxX, y, centerZ, cs, cs, totalHeight, assets.frameMaterial);
  }

  // 4. Dải cửa sổ kính xanh ngang theo từng tầng
  const winT = wt + 0.04;
  for (let floor = 0; floor < maxLevel; floor += 1) {
    const winZ = baseZ + floor * exteriorConfig.floorHeight + exteriorConfig.windowCenterZ;
    addBox(centerX, minY, winZ, width - cs, winT, exteriorConfig.windowHeight, assets.windowMaterial);
    addBox(centerX, maxY, winZ, width - cs, winT, exteriorConfig.windowHeight, assets.windowMaterial);
    addBox(minX, centerY, winZ, winT, depth - cs, exteriorConfig.windowHeight, assets.windowMaterial);
    addBox(maxX, centerY, winZ, winT, depth - cs, exteriorConfig.windowHeight, assets.windowMaterial);
  }

  // 5. Mái bằng và gờ mái thấp (parapet)
  const rt = exteriorConfig.roofThickness;
  addBox(centerX, centerY, topZ + rt / 2, width + bt, depth + bt, rt, assets.roofMaterial);
  const ph = exteriorConfig.parapetHeight;
  const pz = topZ + rt + ph / 2;
  addBox(centerX, minY, pz, width + bt, bt, ph, assets.frameMaterial);
  addBox(centerX, maxY, pz, width + bt, bt, ph, assets.frameMaterial);
  addBox(minX, centerY, pz, bt, depth + bt, ph, assets.frameMaterial);
  addBox(maxX, centerY, pz, bt, depth + bt, ph, assets.frameMaterial);

  // 6. Mái hiên sảnh chính tầng 1 ở mặt tiền phía trước (y = minY)
  const ew = Math.min(exteriorConfig.entranceWidth, width * 0.4);
  const eh = exteriorConfig.entranceHeight;
  const cd = exteriorConfig.canopyDepth;
  addBox(centerX, minY - cd / 2, baseZ + eh, ew, cd, 0.2, assets.frameMaterial);
  addBox(centerX - ew / 2 + 0.12, minY - cd + 0.12, baseZ + eh / 2, 0.22, 0.22, eh, assets.frameMaterial);
  addBox(centerX + ew / 2 - 0.12, minY - cd + 0.12, baseZ + eh / 2, 0.22, 0.22, eh, assets.frameMaterial);

  // 7. Cửa phụ / lối thoát hiểm tầng 1 ở mặt hông bên phải (x = maxX, y = 11.5, khớp nút n1_28)
  const sew = Math.min(exteriorConfig.sideExitWidth, depth * 0.4);
  const seh = exteriorConfig.sideExitHeight;
  const scd = exteriorConfig.sideCanopyDepth;
  const sideY = Math.min(
    Math.max(exteriorConfig.sideExitY, minY + sew / 2 + 0.3),
    maxY - sew / 2 - 0.3,
  );
  addBox(maxX + 0.04, sideY, baseZ + (seh + 0.14) / 2, wt + 0.12, sew + 0.2, seh + 0.14, assets.frameMaterial);
  addBox(maxX + 0.08, sideY, baseZ + seh / 2, 0.08, sew, seh, assets.sideDoorMaterial);
  addBox(maxX + scd / 2, sideY, baseZ + seh + 0.22, scd, sew + 0.6, 0.14, assets.frameMaterial);
  addBox(maxX + scd - 0.04, sideY, baseZ + seh + 0.44, 0.1, 1.1, 0.32, assets.exitSignMaterial);

  // 8. Biểu tượng chữ thập đỏ (+) trên nền trắng gắn mặt tiền tầng mái
  const signY = minY - 0.14;
  const signZ = topZ + rt + ph + exteriorConfig.signBoardHeight / 2;
  addBox(centerX, signY, signZ, exteriorConfig.signBoardWidth, 0.16, exteriorConfig.signBoardHeight, assets.signBoardMaterial);
  const crossY = signY - 0.1;
  addBox(centerX, crossY, signZ, exteriorConfig.crossLength, 0.1, exteriorConfig.crossThickness, assets.crossMaterial);
  addBox(centerX, crossY, signZ, exteriorConfig.crossThickness, 0.1, exteriorConfig.crossLength, assets.crossMaterial);

  return layer;
}
