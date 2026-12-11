-- Sinh tự động dữ liệu voxel_state qua 8 bước thời gian từ voxel_grid_config và fire_source.
INSERT INTO public.voxel_state (scenarioid, time_step, i_idx, j_idx, k_idx, smoke_density, temperature)
SELECT
    fs.scenarioid,
    t.time_step,
    i.i_idx,
    j.j_idx,
    k.k_idx,
    MAX(
        1.0 - SQRT(
            POWER(c.x_min + (i.i_idx + 0.5) * c.dx - fs.center_x, 2) +
            POWER(c.y_min + (j.j_idx + 0.5) * c.dy - fs.center_y, 2)
        ) / LEAST(fs.max_radius, t.time_step * fs.spread_speed)
    ) AS smoke_density,
    MAX(
        25.0 + (fs.peak_temp - 25.0) * (
            1.0 - SQRT(
                POWER(c.x_min + (i.i_idx + 0.5) * c.dx - fs.center_x, 2) +
                POWER(c.y_min + (j.j_idx + 0.5) * c.dy - fs.center_y, 2)
            ) / LEAST(fs.max_radius, t.time_step * fs.spread_speed)
        )
    ) AS temperature
FROM public.fire_source fs
CROSS JOIN public.voxel_grid_config c
CROSS JOIN generate_series(1, 8) AS t(time_step)
CROSS JOIN LATERAL generate_series(
    GREATEST(0, FLOOR((fs.center_x - LEAST(fs.max_radius, t.time_step * fs.spread_speed) - c.x_min) / c.dx)::INT),
    LEAST(FLOOR((c.x_max - c.x_min) / c.dx)::INT - 1, FLOOR((fs.center_x + LEAST(fs.max_radius, t.time_step * fs.spread_speed) - c.x_min) / c.dx)::INT)
) AS i(i_idx)
CROSS JOIN LATERAL generate_series(
    GREATEST(0, FLOOR((fs.center_y - LEAST(fs.max_radius, t.time_step * fs.spread_speed) - c.y_min) / c.dy)::INT),
    LEAST(FLOOR((c.y_max - c.y_min) / c.dy)::INT - 1, FLOOR((fs.center_y + LEAST(fs.max_radius, t.time_step * fs.spread_speed) - c.y_min) / c.dy)::INT)
) AS j(j_idx)
CROSS JOIN LATERAL generate_series(
    GREATEST(0, FLOOR((fs.z_low - c.z_min) / c.dz)::INT),
    LEAST(FLOOR((c.z_max - c.z_min) / c.dz)::INT - 1, CEIL((fs.z_high - c.z_min) / c.dz)::INT - 1)
) AS k(k_idx)
WHERE c.configid = 'MAIN_BUILDING'
  AND SQRT(
      POWER(c.x_min + (i.i_idx + 0.5) * c.dx - fs.center_x, 2) +
      POWER(c.y_min + (j.j_idx + 0.5) * c.dy - fs.center_y, 2)
  ) < LEAST(fs.max_radius, t.time_step * fs.spread_speed)
GROUP BY fs.scenarioid, t.time_step, i.i_idx, j.j_idx, k.k_idx
ON CONFLICT (scenarioid, time_step, i_idx, j_idx, k_idx)
DO UPDATE SET
    smoke_density = EXCLUDED.smoke_density,
    temperature = EXCLUDED.temperature;
