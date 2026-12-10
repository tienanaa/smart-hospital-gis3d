/**
 * Unit test (không cần database): kiểm tra hiển thị lớp chi tiết LOD 4 theo
 * mức hiển thị được chọn (không phụ thuộc khoảng cách cuộn camera) và theo tầng.
 */
import * as THREE from "three";
import { describe, expect, test } from "vitest";
import { updateFloorScene } from "@/component/Floor/useFloorScene";
import type { FloorModel } from "@/component/Floor/types";

function makeModel(): FloorModel {
  const floor1 = new THREE.Group();
  const floor2 = new THREE.Group();
  const lod4Layer = new THREE.Group();
  const detailLevel1 = new THREE.Group();
  detailLevel1.userData.level = 1;
  const detailLevel2 = new THREE.Group();
  detailLevel2.userData.level = 2;
  lod4Layer.add(detailLevel1, detailLevel2);

  return {
    floors: [
      { level: 1, group: floor1 },
      { level: 2, group: floor2 },
    ],
    rooms: [],
    skippedCount: 0,
    routeLayer: new THREE.Group(),
    fireLayer: new THREE.Group(),
    lod4Layer,
    lod4Warnings: [],
  };
}

describe("Hiển thị LOD 4 theo mức chọn", () => {
  test("mặc định ẩn LOD 4 (LOD 3)", () => {
    const model = makeModel();
    updateFloorScene(model, null, null);
    expect(model.lod4Layer.visible).toBe(false);
  });

  test("bật LOD 4 thì hiển thị lớp chi tiết và lọc đúng theo tầng", () => {
    const model = makeModel();
    updateFloorScene(model, null, null, undefined, false, true, true);
    expect(model.lod4Layer.visible).toBe(true);
    expect(model.lod4Layer.children[0].visible).toBe(true);
    expect(model.lod4Layer.children[1].visible).toBe(true);

    updateFloorScene(model, 2, null, undefined, false, true, true);
    expect(model.lod4Layer.visible).toBe(true);
    expect(model.lod4Layer.children[0].visible).toBe(false);
    expect(model.lod4Layer.children[1].visible).toBe(true);
  });

  test("chuyển về LOD 3 thì ẩn ngay lớp LOD 4 dù đang xem riêng một tầng", () => {
    const model = makeModel();
    updateFloorScene(model, 1, null, undefined, false, true, true);
    expect(model.lod4Layer.visible).toBe(true);

    updateFloorScene(model, 1, null, undefined, false, true, false);
    expect(model.lod4Layer.visible).toBe(false);
  });
});
