-- Cấu hình lưới voxel cho tòa nhà bệnh viện.
INSERT INTO public.voxel_grid_config (
    configid, x_min, y_min, z_min, x_max, y_max, z_max,
    dx, dy, dz, smoke_penalty, smoke_block, temp_penalty, temp_block, penalty_factor
)
VALUES (
    'MAIN_BUILDING', 0, 0, 0, 30, 14, 12,
    0.5, 0.5, 0.5, 0.3, 0.6, 60, 100, 3.0
)
ON CONFLICT (configid) DO NOTHING;

-- Danh sách kịch bản mô phỏng cháy.
INSERT INTO public.fire_scenarios (scenarioid, scenarioname, description)
VALUES
    ('S1', 'Bình thường', 'Không cháy, đi theo tuyến ngắn nhất qua hành lang chính'),
    ('S2', 'Cháy hành lang chính', 'Khóa Arc hành lang chính, đổi sang hành lang phụ'),
    ('S3', 'Cháy cầu thang A', 'Khóa Arc thang A giữa tầng 1 và tầng 2, đổi sang thang B'),
    ('S4', 'Bị bao vây', 'Cháy Exit và mọi thang bộ: Không tìm thấy đường thoát')
ON CONFLICT (scenarioid) DO NOTHING;

-- Danh sách tâm phát cháy đầu vào cho các kịch bản S2, S3, S4.
INSERT INTO public.fire_source (sourceid, scenarioid, center_x, center_y, z_low, z_high, max_radius, spread_speed, peak_temp)
VALUES
    (23, 'S2', 16,  8.5, 0,  4, 2.5, 1, 200),
    (13, 'S3',  1,  2.5, 0,  4, 2.5, 1, 200),
    (14, 'S4', 30, 11.5, 0,  4, 2.5, 1, 200),
    (15, 'S4', 16,  0.0, 0,  4, 2.5, 1, 200),
    (16, 'S4',  1, 13.5, 0,  4, 2.5, 1, 200),
    (17, 'S4',  1,  2.0, 0, 12, 2.5, 1, 200),
    (18, 'S4', 29, 11.0, 0, 12, 2.5, 1, 200),
    (19, 'S4',  1,  2.5, 0, 12, 2.5, 1, 200),
    (20, 'S4', 29, 12.0, 0, 12, 2.5, 1, 200),
    (21, 'S4',  1,  2.5, 0, 12, 2.5, 1, 200),
    (22, 'S4', 29, 12.5, 0, 12, 2.5, 1, 200)
ON CONFLICT (sourceid) DO NOTHING;
