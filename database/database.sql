-- Extension hỗ trợ không gian và định tuyến trên PostgreSQL.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgrouting;

-- Nhóm bảng hình học công trình UDM và thuộc tính phòng
CREATE TABLE IF NOT EXISTS public.udm_vertex (
    vertexid VARCHAR(50) PRIMARY KEY,
    x DOUBLE PRECISION NOT NULL,
    y DOUBLE PRECISION NOT NULL,
    z DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS public.udm_edge (
    edgeid VARCHAR(50) PRIMARY KEY,
    start_vertex VARCHAR(50) NOT NULL REFERENCES public.udm_vertex(vertexid) ON DELETE RESTRICT,
    end_vertex VARCHAR(50) NOT NULL REFERENCES public.udm_vertex(vertexid) ON DELETE RESTRICT,
    adjacent_faces JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.udm_solid (
    solidid VARCHAR(50) PRIMARY KEY,
    spacetype VARCHAR(50) NOT NULL,
    face_list JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata JSONB DEFAULT '{}'::jsonb,
    floor_level SMALLINT
);

CREATE TABLE IF NOT EXISTS public.udm_face (
    faceid VARCHAR(50) PRIMARY KEY,
    solidid VARCHAR(50) NOT NULL REFERENCES public.udm_solid(solidid) ON DELETE CASCADE,
    surfacetype VARCHAR(50) NOT NULL,
    edge_list JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS public.udm_complex (
    complexid VARCHAR(50) PRIMARY KEY,
    complex_name VARCHAR(100) NOT NULL,
    solid_list JSONB NOT NULL DEFAULT '[]'::jsonb,
    description TEXT
);

CREATE TABLE IF NOT EXISTS public.infor_solid (
    solidid VARCHAR(50) PRIMARY KEY REFERENCES public.udm_solid(solidid) ON DELETE CASCADE,
    room_name VARCHAR(255) NOT NULL,
    floor_level INTEGER NOT NULL,
    room_type VARCHAR(100) NOT NULL,
    description TEXT
);

-- Nhóm bảng mạng di chuyển
CREATE TABLE IF NOT EXISTS public.node (
    nodeid VARCHAR(50) PRIMARY KEY,
    x DOUBLE PRECISION NOT NULL,
    y DOUBLE PRECISION NOT NULL,
    z DOUBLE PRECISION NOT NULL,
    is_emergency_exit BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.arc (
    arcid VARCHAR(50) PRIMARY KEY,
    from_node VARCHAR(50) NOT NULL REFERENCES public.node(nodeid) ON DELETE RESTRICT,
    to_node VARCHAR(50) NOT NULL REFERENCES public.node(nodeid) ON DELETE RESTRICT,
    cost DOUBLE PRECISION NOT NULL,
    is_blocked BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT chk_arc_different_nodes CHECK (from_node <> to_node),
    CONSTRAINT chk_arc_cost CHECK (cost >= 0)
);

CREATE TABLE IF NOT EXISTS public.node_solid (
    nodeid VARCHAR(50) NOT NULL REFERENCES public.node(nodeid) ON DELETE CASCADE,
    solidid VARCHAR(50) NOT NULL REFERENCES public.udm_solid(solidid) ON DELETE CASCADE,
    PRIMARY KEY (nodeid, solidid)
);

-- Nhóm bảng nội thất mức LOD 4.
CREATE TABLE IF NOT EXISTS public.udm_door (
    doorid VARCHAR(50) PRIMARY KEY,
    solidid VARCHAR(50) NOT NULL REFERENCES public.udm_solid(solidid) ON DELETE CASCADE,
    nodeid VARCHAR(50) REFERENCES public.node(nodeid) ON DELETE SET NULL,
    x DOUBLE PRECISION NOT NULL,
    y DOUBLE PRECISION NOT NULL,
    z DOUBLE PRECISION NOT NULL,
    angle DOUBLE PRECISION NOT NULL DEFAULT 0,
    width DOUBLE PRECISION NOT NULL DEFAULT 0.9,
    height DOUBLE PRECISION NOT NULL DEFAULT 2.1,
    CONSTRAINT chk_udm_door_size CHECK (width > 0 AND height > 0)
);

CREATE TABLE IF NOT EXISTS public.udm_stair (
    stairid VARCHAR(50) PRIMARY KEY,
    from_solidid VARCHAR(50) NOT NULL REFERENCES public.udm_solid(solidid) ON DELETE CASCADE,
    to_solidid VARCHAR(50) NOT NULL REFERENCES public.udm_solid(solidid) ON DELETE CASCADE,
    arcid VARCHAR(50) REFERENCES public.arc(arcid) ON DELETE SET NULL,
    step_count INTEGER NOT NULL DEFAULT 12,
    direction VARCHAR(10) NOT NULL DEFAULT 'y-',
    CONSTRAINT chk_udm_stair_diff_solids CHECK (from_solidid <> to_solidid),
    CONSTRAINT chk_udm_stair_steps CHECK (step_count >= 2 AND step_count <= 40),
    CONSTRAINT chk_udm_stair_dir CHECK (direction IN ('x+', 'x-', 'y+', 'y-'))
);

CREATE TABLE IF NOT EXISTS public.udm_bench (
    benchid VARCHAR(50) PRIMARY KEY,
    solidid VARCHAR(50) REFERENCES public.udm_solid(solidid) ON DELETE SET NULL,
    floor_level SMALLINT NOT NULL DEFAULT 1,
    x DOUBLE PRECISION NOT NULL,
    y DOUBLE PRECISION NOT NULL,
    z DOUBLE PRECISION NOT NULL DEFAULT 0,
    angle DOUBLE PRECISION NOT NULL DEFAULT 0,
    length DOUBLE PRECISION NOT NULL DEFAULT 1.5 CHECK (length > 0),
    depth DOUBLE PRECISION NOT NULL DEFAULT 0.42 CHECK (depth > 0),
    compact BOOLEAN NOT NULL DEFAULT false
);

-- Nhóm bảng mô phỏng hỏa hoạn và trường Voxel 3D.
CREATE TABLE IF NOT EXISTS public.voxel_grid_config (
    configid VARCHAR(50) PRIMARY KEY DEFAULT 'MAIN_BUILDING',
    x_min DOUBLE PRECISION NOT NULL DEFAULT 0,
    y_min DOUBLE PRECISION NOT NULL DEFAULT 0,
    z_min DOUBLE PRECISION NOT NULL DEFAULT 0,
    x_max DOUBLE PRECISION NOT NULL,
    y_max DOUBLE PRECISION NOT NULL,
    z_max DOUBLE PRECISION NOT NULL,
    dx DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    dy DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    dz DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    smoke_penalty DOUBLE PRECISION NOT NULL DEFAULT 0.3,
    smoke_block DOUBLE PRECISION NOT NULL DEFAULT 0.6,
    temp_penalty DOUBLE PRECISION NOT NULL DEFAULT 60,
    temp_block DOUBLE PRECISION NOT NULL DEFAULT 100,
    penalty_factor DOUBLE PRECISION NOT NULL DEFAULT 3.0
);

CREATE TABLE IF NOT EXISTS public.fire_scenarios (
    scenarioid VARCHAR(50) PRIMARY KEY,
    scenarioname VARCHAR(100) NOT NULL,
    description TEXT
);
CREATE TABLE public.fire_source (
  sourceid integer NOT NULL DEFAULT nextval('fire_source_sourceid_seq'::regclass),
  scenarioid character varying NOT NULL,
  center_x double precision NOT NULL,
  center_y double precision NOT NULL,
  z_low double precision NOT NULL,
  z_high double precision NOT NULL,
  max_radius double precision NOT NULL DEFAULT 4.0,
  spread_speed double precision NOT NULL DEFAULT 0.5,
  peak_temp double precision NOT NULL DEFAULT 200,
  CONSTRAINT fire_source_pkey PRIMARY KEY (sourceid),
  CONSTRAINT fire_source_scenarioid_fkey FOREIGN KEY (scenarioid) REFERENCES public.fire_scenarios(scenarioid)
);
CREATE TABLE public.voxel_state (
  scenarioid character varying NOT NULL,
  time_step integer NOT NULL,
  i_idx integer NOT NULL,
  j_idx integer NOT NULL,
  k_idx integer NOT NULL,
  smoke_density double precision NOT NULL,
  temperature double precision NOT NULL,
  CONSTRAINT voxel_state_pkey PRIMARY KEY (scenarioid, time_step, i_idx, j_idx, k_idx),
  CONSTRAINT voxel_state_scenarioid_fkey FOREIGN KEY (scenarioid) REFERENCES public.fire_scenarios(scenarioid)
);
CREATE TABLE public.infor_solid (
  solidid character varying NOT NULL,
  room_name character varying NOT NULL,
  floor_level integer NOT NULL,
  room_type character varying NOT NULL,
  description text,
  CONSTRAINT infor_solid_pkey PRIMARY KEY (solidid),
  CONSTRAINT fk_solid FOREIGN KEY (solidid) REFERENCES public.udm_solid(solidid)
);
CREATE TABLE public.udm_door (
  doorid character varying NOT NULL,
  solidid character varying NOT NULL,
  nodeid character varying,
  x double precision NOT NULL,
  y double precision NOT NULL,
  z double precision NOT NULL,
  angle double precision NOT NULL DEFAULT 0,
  width double precision NOT NULL DEFAULT 0.9,
  height double precision NOT NULL DEFAULT 2.1,
  CONSTRAINT udm_door_pkey PRIMARY KEY (doorid),
  CONSTRAINT udm_door_solidid_fkey FOREIGN KEY (solidid) REFERENCES public.udm_solid(solidid),
  CONSTRAINT udm_door_nodeid_fkey FOREIGN KEY (nodeid) REFERENCES public.node(nodeid)
);
CREATE TABLE public.udm_stair (
  stairid character varying NOT NULL,
  from_solidid character varying NOT NULL,
  to_solidid character varying NOT NULL,
  arcid character varying,
  step_count integer NOT NULL DEFAULT 12 CHECK (step_count >= 2 AND step_count <= 40),
  direction character varying NOT NULL DEFAULT 'y-'::character varying CHECK (direction::text = ANY (ARRAY['x+'::character varying, 'x-'::character varying, 'y+'::character varying, 'y-'::character varying]::text[])),
  CONSTRAINT udm_stair_pkey PRIMARY KEY (stairid),
  CONSTRAINT udm_stair_from_solidid_fkey FOREIGN KEY (from_solidid) REFERENCES public.udm_solid(solidid),
  CONSTRAINT udm_stair_to_solidid_fkey FOREIGN KEY (to_solidid) REFERENCES public.udm_solid(solidid),
  CONSTRAINT udm_stair_arcid_fkey FOREIGN KEY (arcid) REFERENCES public.arc(arcid)
);
CREATE TABLE public.udm_bench (
  benchid character varying NOT NULL,
  solidid character varying,
  floor_level smallint NOT NULL DEFAULT 1,
  x double precision NOT NULL,
  y double precision NOT NULL,
  z double precision NOT NULL DEFAULT 0,
  angle double precision NOT NULL DEFAULT 0,
  length double precision NOT NULL DEFAULT 1.5 CHECK (length > 0::double precision),
  depth double precision NOT NULL DEFAULT 0.42 CHECK (depth > 0::double precision),
  compact boolean NOT NULL DEFAULT false,
  CONSTRAINT udm_bench_pkey PRIMARY KEY (benchid),
  CONSTRAINT udm_bench_solidid_fkey FOREIGN KEY (solidid) REFERENCES public.udm_solid(solidid)
);