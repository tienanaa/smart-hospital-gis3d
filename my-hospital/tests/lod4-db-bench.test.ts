/**
 * Unit test (không cần database): kiểm tra applyLod4DbLayer dựng đúng các băng ghế
 * từ bảng udm_bench (tọa độ, góc xoay, chiều dài, độ sâu, tầng) và thay thế băng ghế cũ.
 */
import * as THREE from "three";
import { describe, expect, test } from "vitest";
import { applyLod4DbLayer, type Lod4DbData } from "@/component/Floor/lod4DbLayer";

describe("Băng ghế LOD 4 từ database (udm_bench)", () => {
  test("dựng mesh băng ghế từ dữ liệu DB và xóa băng ghế tính tay cũ", () => {
    const layer = new THREE.Group();
    const legacyBench = new THREE.Group();
    legacyBench.name = "corridor-bench";
    const legacyCompact = new THREE.Group();
    legacyCompact.name = "compact-corridor-bench";
    layer.add(legacyBench, legacyCompact);

    const data: Lod4DbData = {
      doors: [],
      stairs: [],
      benches: [
        {
          benchid: "b_2_01",
          solidid: "s_pk_mat",
          floor_level: 2,
          x: 0.98,
          y: 8.19,
          z: 4,
          angle: 0,
          length: 1.55,
          depth: 0.42,
          compact: false,
        },
        {
          benchid: "b_2_02",
          solidid: "s_pk_tieuhoa",
          floor_level: 2,
          x: 6.03,
          y: 5.81,
          z: 4,
          angle: 3.1416,
          length: 2.05,
          depth: 0.42,
          compact: true,
        },
      ],
    };

    applyLod4DbLayer(layer, data, []);

    expect(layer.children.map((child) => child.name)).toEqual([
      "db-bench-b_2_01",
      "db-bench-b_2_02",
    ]);

    const first = layer.children[0] as THREE.Group;
    expect(first.userData.level).toBe(2);
    expect(first.position.toArray()).toEqual([0.98, 8.19, 4]);
    expect(first.rotation.z).toBeCloseTo(0);
    const seat = first.children[0] as THREE.Mesh;
    expect(seat.scale.x).toBeCloseTo(1.55);
    expect(seat.scale.y).toBeCloseTo(0.42);
    const back = first.children[1] as THREE.Mesh;
    expect(back.position.y).toBeGreaterThan(0);

    const second = layer.children[1] as THREE.Group;
    expect(second.rotation.z).toBeCloseTo(3.1416);
    expect(second.userData.compact).toBe(true);
  });
});
