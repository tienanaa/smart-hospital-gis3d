-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.spatial_ref_sys (
  srid integer NOT NULL CHECK (srid > 0 AND srid <= 998999),
  auth_name character varying,
  auth_srid integer,
  srtext character varying,
  proj4text character varying,
  CONSTRAINT spatial_ref_sys_pkey PRIMARY KEY (srid)
);
CREATE TABLE public.udm_vertex (
  vertexid character varying NOT NULL,
  x double precision NOT NULL,
  y double precision NOT NULL,
  z double precision NOT NULL,
  CONSTRAINT udm_vertex_pkey PRIMARY KEY (vertexid)
);
CREATE TABLE public.udm_edge (
  edgeid character varying NOT NULL,
  start_vertex character varying NOT NULL,
  end_vertex character varying NOT NULL,
  adjacent_faces jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT udm_edge_pkey PRIMARY KEY (edgeid),
  CONSTRAINT udm_edge_start_vertex_fkey FOREIGN KEY (start_vertex) REFERENCES public.udm_vertex(vertexid),
  CONSTRAINT udm_edge_end_vertex_fkey FOREIGN KEY (end_vertex) REFERENCES public.udm_vertex(vertexid)
);
CREATE TABLE public.udm_solid (
  solidid character varying NOT NULL,
  spacetype character varying NOT NULL,
  face_list jsonb NOT NULL DEFAULT '[]'::jsonb,
  metadata jsonb DEFAULT '{}'::jsonb,
  floor_level smallint,
  CONSTRAINT udm_solid_pkey PRIMARY KEY (solidid)
);
CREATE TABLE public.udm_face (
  faceid character varying NOT NULL,
  solidid character varying NOT NULL,
  surfacetype character varying NOT NULL,
  edge_list jsonb NOT NULL,
  CONSTRAINT udm_face_pkey PRIMARY KEY (faceid),
  CONSTRAINT udm_face_solidid_fkey FOREIGN KEY (solidid) REFERENCES public.udm_solid(solidid)
);
CREATE TABLE public.udm_complex (
  complexid character varying NOT NULL,
  complex_name character varying NOT NULL,
  solid_list jsonb NOT NULL DEFAULT '[]'::jsonb,
  description text,
  CONSTRAINT udm_complex_pkey PRIMARY KEY (complexid)
);
CREATE TABLE public.node (
  nodeid character varying NOT NULL,
  x double precision NOT NULL,
  y double precision NOT NULL,
  z double precision NOT NULL,
  is_emergency_exit boolean NOT NULL DEFAULT false,
  CONSTRAINT node_pkey PRIMARY KEY (nodeid)
);
CREATE TABLE public.arc (
  arcid character varying NOT NULL,
  from_node character varying NOT NULL,
  to_node character varying NOT NULL,
  cost double precision NOT NULL CHECK (cost >= 0::double precision),
  is_blocked boolean NOT NULL DEFAULT false,
  CONSTRAINT arc_pkey PRIMARY KEY (arcid),
  CONSTRAINT arc_from_node_fkey FOREIGN KEY (from_node) REFERENCES public.node(nodeid),
  CONSTRAINT arc_to_node_fkey FOREIGN KEY (to_node) REFERENCES public.node(nodeid)
);
CREATE TABLE public.node_solid (
  nodeid character varying NOT NULL,
  solidid character varying NOT NULL,
  CONSTRAINT node_solid_pkey PRIMARY KEY (nodeid, solidid),
  CONSTRAINT node_solid_nodeid_fkey FOREIGN KEY (nodeid) REFERENCES public.node(nodeid),
  CONSTRAINT node_solid_solidid_fkey FOREIGN KEY (solidid) REFERENCES public.udm_solid(solidid)
);
CREATE TABLE public.voxel_grid_config (
  configid character varying NOT NULL DEFAULT 'MAIN_BUILDING'::character varying,
  x_min double precision NOT NULL DEFAULT 0,
  y_min double precision NOT NULL DEFAULT 0,
  z_min double precision NOT NULL DEFAULT 0,
  x_max double precision NOT NULL,
  y_max double precision NOT NULL,
  z_max double precision NOT NULL,
  dx double precision NOT NULL DEFAULT 0.5,
  dy double precision NOT NULL DEFAULT 0.5,
  dz double precision NOT NULL DEFAULT 0.5,
  smoke_penalty double precision NOT NULL DEFAULT 0.3,
  smoke_block double precision NOT NULL DEFAULT 0.6,
  temp_penalty double precision NOT NULL DEFAULT 60,
  temp_block double precision NOT NULL DEFAULT 100,
  penalty_factor double precision NOT NULL DEFAULT 3.0,
  CONSTRAINT voxel_grid_config_pkey PRIMARY KEY (configid)
);
CREATE TABLE public.fire_scenarios (
  scenarioid character varying NOT NULL,
  scenarioname character varying NOT NULL,
  description text,
  CONSTRAINT fire_scenarios_pkey PRIMARY KEY (scenarioid)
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