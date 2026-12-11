-- Cập nhật cờ is_blocked trên bảng arc theo kịch bản cháy và bước thời gian
CREATE OR REPLACE FUNCTION public.apply_scenario(p_scn VARCHAR, p_t INTEGER DEFAULT 8)
RETURNS INTEGER
LANGUAGE plpgsql
AS $function$
DECLARE
    v_blocked INT;
BEGIN
    UPDATE public.arc SET is_blocked = FALSE;

    -- Chặn các cung đi qua ô voxel vượt ngưỡng khói hoặc nhiệt độ tại tầm cao z + 1.0
    UPDATE public.arc SET is_blocked = TRUE
    WHERE arcid IN (
        SELECT DISTINCT a.arcid
        FROM public.arc a
        JOIN public.node n1 ON n1.nodeid = a.from_node
        JOIN public.node n2 ON n2.nodeid = a.to_node
        CROSS JOIN public.voxel_grid_config c
        CROSS JOIN LATERAL (
            SELECT GREATEST(1, ceil(sqrt((n2.x - n1.x)^2 + (n2.y - n1.y)^2 + (n2.z - n1.z)^2) / 0.25)::int) AS n
        ) q
        CROSS JOIN LATERAL generate_series(0, q.n) AS gs(s)
        JOIN public.voxel_state v
          ON v.scenarioid = p_scn
         AND v.time_step = p_t
         AND v.i_idx = floor((n1.x + (n2.x - n1.x) * gs.s / q.n - c.x_min) / c.dx)
         AND v.j_idx = floor((n1.y + (n2.y - n1.y) * gs.s / q.n - c.y_min) / c.dy)
         AND v.k_idx = floor((n1.z + (n2.z - n1.z) * gs.s / q.n + 1.0 - c.z_min) / c.dz)
        WHERE v.smoke_density >= c.smoke_block
           OR v.temperature >= c.temp_block
    );

    -- Khóa các cung liên quan tới thang máy khi có sự cố cháy
    IF p_scn <> 'S1' THEN
        UPDATE public.arc SET is_blocked = TRUE
        WHERE from_node IN (
            SELECT ns.nodeid FROM public.node_solid ns
            JOIN public.udm_solid s ON s.solidid = ns.solidid
            WHERE lower(s.spacetype) = 'elevator'
        )
        OR to_node IN (
            SELECT ns.nodeid FROM public.node_solid ns
            JOIN public.udm_solid s ON s.solidid = ns.solidid
            WHERE lower(s.spacetype) = 'elevator'
        );
    END IF;

    SELECT count(*) INTO v_blocked FROM public.arc WHERE is_blocked;
    RETURN v_blocked;
END;
$function$;
