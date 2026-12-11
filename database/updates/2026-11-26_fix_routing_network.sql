-- Script idempotent sửa lỗi dữ liệu mạng lưới đường đi trên Supabase.
BEGIN;

-- Đảm bảo các cột trạng thái tồn tại trên bảng node và arc.
ALTER TABLE node ADD COLUMN IF NOT EXISTS is_emergency_exit BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE arc  ADD COLUMN IF NOT EXISTS is_blocked        BOOLEAN NOT NULL DEFAULT false;

-- Mở khóa các cung lối vào thang máy bị khóa cố định.
UPDATE arc SET is_blocked = false
WHERE is_blocked
  AND arcid IN ('a1_27', 'a2_1', 'a2_2', 'a2_7', 'arc_3_19');

-- Mở khóa các cung trục thang máy giữa các tầng.
UPDATE arc SET is_blocked = false
WHERE is_blocked
  AND arcid IN ('a_tm_1', 'a_tm_2');

-- Mở khóa các cung hành lang chính tầng 2 bị cắt.
UPDATE arc SET is_blocked = false
WHERE is_blocked
  AND arcid IN ('a2_12', 'a2_13', 'a2_31');

-- Gỡ liên kết node_solid bị gắn sai tầng giữa 3N_15 và s_bhyt.
DELETE FROM node_solid
WHERE nodeid = '3N_15' AND solidid = 's_bhyt';

-- Xóa solid thừa s_stair3 không có dữ liệu hình học và liên kết.
UPDATE udm_complex
SET solid_list = solid_list - 's_stair3'
WHERE solid_list ? 's_stair3';

DELETE FROM node_solid WHERE solidid = 's_stair3';
DELETE FROM udm_face   WHERE solidid = 's_stair3';
UPDATE arc SET left_poly  = NULL WHERE left_poly  = 's_stair3';
UPDATE arc SET right_poly = NULL WHERE right_poly = 's_stair3';
DELETE FROM udm_solid  WHERE solidid = 's_stair3';

-- Kiểm tra toàn vẹn mạng sau khi cập nhật (tự rollback nếu còn lỗi).
DO $$
DECLARE
  bad TEXT;
BEGIN
  SELECT string_agg(arcid, ', ') INTO bad FROM arc WHERE is_blocked;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Còn arc bị khóa: %', bad; END IF;

  SELECT string_agg(n.nodeid, ', ') INTO bad FROM node n
  WHERE NOT EXISTS (
    SELECT 1 FROM arc a
    WHERE NOT a.is_blocked AND (a.from_node = n.nodeid OR a.to_node = n.nodeid)
  );
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Node bị cô lập: %', bad; END IF;

  SELECT string_agg(s.solidid, ', ') INTO bad FROM udm_solid s
  WHERE NOT EXISTS (SELECT 1 FROM node_solid ns WHERE ns.solidid = s.solidid);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Phòng chưa gắn node: %', bad; END IF;

  SELECT string_agg(ns.nodeid || '->' || ns.solidid, ', ') INTO bad
  FROM node_solid ns
  JOIN node n      ON n.nodeid = ns.nodeid
  JOIN udm_solid s ON s.solidid = ns.solidid
  WHERE ROUND(n.z / 4) + 1 <> s.floor_level;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'Node gắn phòng khác tầng: %', bad; END IF;

  RAISE NOTICE 'Mạng lưới đường đi hợp lệ.';
END $$;

COMMIT;
