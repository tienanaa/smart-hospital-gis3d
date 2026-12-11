-- Đếm số lượng bản ghi của toàn bộ 16 bảng nghiệp vụ.
SELECT 'udm_vertex' AS table_name, COUNT(*) AS row_count FROM public.udm_vertex
UNION ALL SELECT 'udm_edge', COUNT(*) FROM public.udm_edge
UNION ALL SELECT 'udm_face', COUNT(*) FROM public.udm_face
UNION ALL SELECT 'udm_solid', COUNT(*) FROM public.udm_solid
UNION ALL SELECT 'udm_complex', COUNT(*) FROM public.udm_complex
UNION ALL SELECT 'infor_solid', COUNT(*) FROM public.infor_solid
UNION ALL SELECT 'udm_door', COUNT(*) FROM public.udm_door
UNION ALL SELECT 'udm_stair', COUNT(*) FROM public.udm_stair
UNION ALL SELECT 'udm_bench', COUNT(*) FROM public.udm_bench
UNION ALL SELECT 'node', COUNT(*) FROM public.node
UNION ALL SELECT 'arc', COUNT(*) FROM public.arc
UNION ALL SELECT 'node_solid', COUNT(*) FROM public.node_solid
UNION ALL SELECT 'voxel_grid_config', COUNT(*) FROM public.voxel_grid_config
UNION ALL SELECT 'fire_scenarios', COUNT(*) FROM public.fire_scenarios
UNION ALL SELECT 'fire_source', COUNT(*) FROM public.fire_source
UNION ALL SELECT 'voxel_state', COUNT(*) FROM public.voxel_state;

-- Kiểm tra các lỗi toàn vẹn cơ bản của mạng di chuyển 3D.
SELECT
    (SELECT COUNT(*) FROM public.node WHERE is_emergency_exit) AS exit_nodes,
    (SELECT COUNT(*) FROM public.arc WHERE is_blocked) AS blocked_arcs,
    (SELECT COUNT(*) FROM public.udm_solid s WHERE NOT EXISTS (SELECT 1 FROM public.node_solid ns WHERE ns.solidid = s.solidid)) AS unlinked_solids,
    (SELECT COUNT(*) FROM public.node n WHERE NOT EXISTS (SELECT 1 FROM public.arc a WHERE a.from_node = n.nodeid OR a.to_node = n.nodeid)) AS isolated_nodes,
    (SELECT COUNT(*) FROM public.node_solid ns JOIN public.node n ON n.nodeid = ns.nodeid JOIN public.udm_solid s ON s.solidid = ns.solidid WHERE ROUND(n.z / 4) + 1 <> s.floor_level) AS wrong_floor_links;

-- Thống kê số ô voxel và bước thời gian theo từng kịch bản cháy.
SELECT
    fs.scenarioid,
    fs.scenarioname,
    COUNT(vs.time_step) AS voxel_rows,
    MIN(vs.time_step) AS min_step,
    MAX(vs.time_step) AS max_step,
    ROUND(MAX(vs.smoke_density)::NUMERIC, 3) AS max_smoke,
    ROUND(MAX(vs.temperature)::NUMERIC, 1) AS max_temp
FROM public.fire_scenarios fs
LEFT JOIN public.voxel_state vs ON vs.scenarioid = fs.scenarioid
GROUP BY fs.scenarioid, fs.scenarioname
ORDER BY fs.scenarioid;
